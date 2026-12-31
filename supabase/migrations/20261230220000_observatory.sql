-- Observatory: pageviews anônimos (LGPD), credencial e sessões do painel.
-- As tabelas ficam em `obs`, schema que a API não expõe. O acesso é só pelas funções
-- public.obs_*, executáveis apenas pelo service_role (a Edge Function `observatory`).
create extension if not exists pgcrypto with schema extensions;

create schema obs;
revoke all on schema obs from public, anon, authenticated;

create table obs.pageviews (
  id                   bigint generated always as identity primary key,
  site_key             text not null check (site_key ~ '^[a-z0-9-]{1,40}$'),
  ts                   timestamptz not null,
  page                 text not null default '',
  pathname             text not null default '',
  referrer             text not null default '',
  page_title           text not null default '',
  timezone             text not null default '',
  timezone_offset      numeric,
  language             text not null default '',
  device_type          text not null default '',
  screen_orientation   text not null default '',
  connection_type      text not null default '',
  load_time            numeric,
  utm_source           text not null default '',
  utm_medium           text not null default '',
  utm_campaign         text not null default '',
  utm_term             text not null default '',
  utm_content          text not null default '',
  prefers_color_scheme text not null default '',
  -- Só existem no histórico das planilhas antigas; o snippet atual não coleta.
  os                   text not null default '',
  browser              text not null default '',
  returning_visitor    boolean,
  -- Mesma chave de deduplicação do painel; torna a importação repetível.
  constraint pageviews_dedupe unique (site_key, ts, pathname)
);
comment on table obs.pageviews is 'Pageviews anônimos. Sem IP, user agent, cookie ou id de sessão.';

create table obs.credential (
  id          boolean primary key default true check (id),
  secret_hash text not null
);
comment on column obs.credential.secret_hash is 'bcrypt(sha256_hex(senha))';

create table obs.sessions (
  token_hash   text primary key,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table obs.login_failures (at timestamptz not null default now());

alter table obs.pageviews      enable row level security;
alter table obs.credential     enable row level security;
alter table obs.sessions       enable row level security;
alter table obs.login_failures enable row level security;

-- Troca a senha: select obs.set_password('nova senha'); encerra as sessões abertas.
create function obs.set_password(p_password text) returns void
language plpgsql set search_path = '' as $$
begin
  if length(coalesce(p_password, '')) < 8 then raise exception 'senha com menos de 8 caracteres'; end if;
  insert into obs.credential (secret_hash)
  values (extensions.crypt(encode(extensions.digest(p_password, 'sha256'), 'hex'), extensions.gen_salt('bf', 10)))
  on conflict (id) do update set secret_hash = excluded.secret_hash;
  delete from obs.sessions;
end $$;

-- Login: devolve o token, ou o motivo da recusa. 20 falhas em 10 min travam novas tentativas.
create function public.obs_login(p_password text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hash  text;
  v_token text;
begin
  delete from obs.login_failures where at < now() - interval '10 minutes';
  if (select count(*) from obs.login_failures) >= 20 then
    return jsonb_build_object('error', 'locked');
  end if;
  select secret_hash into v_hash from obs.credential;
  if v_hash is null
     or extensions.crypt(encode(extensions.digest(coalesce(p_password, ''), 'sha256'), 'hex'), v_hash) <> v_hash then
    insert into obs.login_failures default values;
    return jsonb_build_object('error', 'invalid_password');
  end if;
  delete from obs.sessions
   where last_seen_at < now() - interval '1 hour' or created_at < now() - interval '12 hours';
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into obs.sessions (token_hash) values (encode(extensions.digest(v_token, 'sha256'), 'hex'));
  return jsonb_build_object('token', v_token);
end $$;

-- Dados do painel em formato colunar. Sessão deslizante de 1 h, com teto de 12 h.
create function public.obs_data(p_token text, p_sites text[], p_since timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_sites jsonb;
begin
  update obs.sessions set last_seen_at = now()
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
     and last_seen_at > now() - interval '1 hour'
     and created_at > now() - interval '12 hours';
  if not found then return jsonb_build_object('error', 'unauthorized'); end if;

  select coalesce(jsonb_object_agg(s.key, jsonb_build_object('status', 'ok', 'values', s.vals)), '{}'::jsonb)
    into v_sites
    from (
      select k.key, coalesce((
        select jsonb_agg(jsonb_build_array(
                 to_char(v.ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                 v.page, v.pathname, v.referrer, v.page_title, v.timezone, v.timezone_offset, v.language,
                 v.device_type, v.screen_orientation, v.connection_type, v.load_time,
                 v.utm_source, v.utm_medium, v.utm_campaign, v.utm_term, v.utm_content,
                 v.prefers_color_scheme, v.os, v.browser, v.returning_visitor) order by v.ts, v.id)
          from obs.pageviews v
         where v.site_key = k.key and (p_since is null or v.ts > p_since)), '[]'::jsonb) as vals
        from (select distinct unnest(p_sites) as key) k
    ) s;

  return jsonb_build_object(
    'fetchedAt', now(),
    'delta', p_since is not null,
    'headers', jsonb_build_array('timestamp', 'page', 'pathname', 'referrer', 'pageTitle', 'timezone', 'timezoneOffset',
      'language', 'deviceType', 'screenOrientation', 'connectionType', 'loadTime', 'utmSource', 'utmMedium', 'utmCampaign',
      'utmTerm', 'utmContent', 'prefersColorScheme', 'os', 'browser', 'returning'),
    'sites', v_sites);
end $$;

-- Grava um pageview com a hora do servidor. Limite de 60 por minuto por site.
create function public.obs_track(p_site text, p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from obs.pageviews where site_key = p_site and ts > now() - interval '1 minute') >= 60 then
    return 'limited';
  end if;
  insert into obs.pageviews (site_key, ts, page, pathname, referrer, page_title, timezone, timezone_offset, language,
    device_type, screen_orientation, connection_type, load_time, utm_source, utm_medium, utm_campaign, utm_term,
    utm_content, prefers_color_scheme)
  values (p_site, date_trunc('milliseconds', clock_timestamp()),
    coalesce(p->>'page', ''), coalesce(p->>'pathname', ''), coalesce(p->>'referrer', ''), coalesce(p->>'pageTitle', ''),
    coalesce(p->>'timezone', ''), (p->>'timezoneOffset')::numeric, coalesce(p->>'language', ''),
    coalesce(p->>'deviceType', ''), coalesce(p->>'screenOrientation', ''), coalesce(p->>'connectionType', ''),
    (p->>'loadTime')::numeric, coalesce(p->>'utmSource', ''), coalesce(p->>'utmMedium', ''),
    coalesce(p->>'utmCampaign', ''), coalesce(p->>'utmTerm', ''), coalesce(p->>'utmContent', ''),
    coalesce(p->>'prefersColorScheme', ''))
  on conflict on constraint pageviews_dedupe do nothing;
  return 'ok';
end $$;

revoke all on function obs.set_password(text) from public, anon, authenticated;
revoke all on function public.obs_login(text) from public, anon, authenticated;
revoke all on function public.obs_data(text, text[], timestamptz) from public, anon, authenticated;
revoke all on function public.obs_track(text, jsonb) from public, anon, authenticated;
grant execute on function public.obs_login(text) to service_role;
grant execute on function public.obs_data(text, text[], timestamptz) to service_role;
grant execute on function public.obs_track(text, jsonb) to service_role;
