// Teste de ponta a ponta contra um Supabase local (Docker). Uso:
//   npx supabase@2 start && npx supabase@2 functions serve observatory
//   node tests/integration/observatory.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const API = "http://127.0.0.1:54321";
const URL_FN = `${API}/functions/v1/observatory`;
const PANEL = "https://avnergomes.github.io";
const SITE = "https://piazada.pages.dev";
const PASSWORD = "senha-de-teste-ç";

const sql = (text) => execFileSync("docker", ["exec", "-i", "supabase_db_controlpanel", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-Atq"], { input: text, encoding: "utf8" }).trim();
const call = async (body, origin = PANEL) => {
  const response = await fetch(URL_FN, { method: "POST", headers: { origin, "Content-Type": "text/plain" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};

sql(`select obs.set_password('${PASSWORD}'); delete from obs.login_failures; delete from obs.pageviews where page_title like 'Teste ã%';`);

// Login
assert.equal((await call({ action: "login", password: "errada" })).body.error, "invalid_password");
const { token } = (await call({ action: "login", password: PASSWORD })).body;
assert.match(token, /^[0-9a-f]{64}$/);
assert.equal(sql(`select count(*) from obs.sessions where token_hash = '${token}'`), "0", "o token não pode ficar em claro");

// Leitura
assert.equal((await call({ action: "getData", token: "falso" })).body.error, "unauthorized");
const full = (await call({ action: "getData", token })).body;
const keys = Object.keys(full.sites);
const totals = JSON.parse(sql("select coalesce(json_object_agg(site_key, n), '{}') from (select site_key, count(*) n from obs.pageviews group by 1) t"));
for (const key of keys) assert.equal(full.sites[key].values.length, totals[key] || 0, `total de ${key}`);
assert.ok(!keys.includes("dgp-comando"), "site migrado não vai para o painel");

// Gravação: acento preservado, hora do servidor, delta
const since = new Date(Date.now() - 5000).toISOString();
const hit = { page: `${SITE}/`, pathname: "/", pageTitle: "Teste ã ç é", timestamp: "2099-01-01T00:00:00Z", timezoneOffset: 180, loadTime: 812 };
assert.equal((await call(hit, SITE)).status, 200);
assert.equal((await call(hit, "https://evil.example.com")).status, 403);
const delta = (await call({ action: "getData", token, since })).body;
assert.equal(delta.delta, true);
const row = Object.fromEntries(delta.headers.map((h, i) => [h, delta.sites.piazada.values.at(-1)[i]]));
assert.equal(row.pageTitle, "Teste ã ç é");
assert.equal(row.loadTime, 812);
assert.ok(Math.abs(Date.parse(row.timestamp) - Date.now()) < 60000, "usa a hora do servidor");

// Sessão vencida
sql("update obs.sessions set last_seen_at = now() - interval '61 minutes'");
assert.equal((await call({ action: "getData", token })).body.error, "unauthorized");

// Limite por site e trava de login
sql("insert into obs.pageviews (site_key, ts, pathname, page_title) select 'piazada', now() - i * interval '1 millisecond', '/', 'Teste ã limite' from generate_series(1, 60) i");
assert.equal((await call(hit, SITE)).status, 429);
sql("insert into obs.login_failures select now() from generate_series(1, 20)");
assert.equal((await call({ action: "login", password: PASSWORD })).body.error, "locked");

// Sem a Edge Function ninguém entra: anon não executa as funções nem vê o schema.
const env = Object.fromEntries(execFileSync("docker", ["exec", "supabase_edge_runtime_controlpanel", "env"], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const anon = env.SUPABASE_ANON_KEY;
assert.ok(anon, "chave anon local");
for (const [name, args] of [["obs_login", { p_password: "x" }], ["obs_data", { p_token: "x", p_sites: [] }], ["obs_track", { p_site: "piazada", p: {} }]]) {
  const response = await fetch(`${API}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  assert.ok([401, 403, 404].includes(response.status), `${name} exposta ao anon: ${response.status}`);
}

sql("delete from obs.pageviews where page_title like 'Teste ã%'; delete from obs.login_failures; delete from obs.sessions;");
console.log("integração: ok");
