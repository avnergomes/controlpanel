// Backend do painel: recebe pageviews dos sites e atende login e leitura do painel.
// Sem dependência de Deno: `rpc(nome, args)` é injetado, e os testes rodam em Node.
import { SITES } from "../../../src/sites.js";

const PANEL_ORIGIN = "https://avnergomes.github.io";
const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const MAX_BODY = 5000;
const MAX_TEXT = 500;

const TEXT_FIELDS = [
  "page", "pathname", "referrer", "pageTitle", "timezone", "language", "deviceType", "screenOrientation",
  "connectionType", "utmSource", "utmMedium", "utmCampaign", "utmTerm", "utmContent", "prefersColorScheme",
];
const NUMBER_FIELDS = ["timezoneOffset", "loadTime"];

// Caminho mais longo primeiro: um site dentro de outro host vence o site da raiz.
const ROUTES = SITES
  .map((site) => {
    const url = new URL(site.url);
    return { key: site.key, origin: url.origin, path: url.pathname.replace(/\/$/, "") };
  })
  .sort((a, b) => b.path.length - a.path.length);

// O site sai do cabeçalho Origin (que a página não falsifica) e do caminho da página.
export function identifySite(origin, page) {
  let path = "/";
  try {
    const url = new URL(String(page || "/"), origin);
    if (url.origin !== origin) return null;
    path = url.pathname;
  } catch {
    return null;
  }
  const route = ROUTES.find((r) => r.origin === origin && (!r.path || path === r.path || path.startsWith(`${r.path}/`)));
  return route ? route.key : null;
}

export function cleanPayload(data) {
  const out = {};
  // O Postgres recusa o caractere nulo em texto.
  for (const field of TEXT_FIELDS) out[field] = String(data[field] ?? "").replaceAll("\u0000", "").slice(0, MAX_TEXT);
  for (const field of NUMBER_FIELDS) {
    const raw = data[field];
    const n = raw === null || raw === undefined || raw === "" ? NaN : Number(raw);
    out[field] = Number.isFinite(n) ? n : null;
  }
  return out;
}

function parseSince(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function createHandler(rpc) {
  return async function handle(request) {
    const origin = request.headers.get("origin") || "";
    const fromPanel = origin === PANEL_ORIGIN || LOCALHOST.test(origin);
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        Vary: "Origin",
        ...(fromPanel ? { "Access-Control-Allow-Origin": origin } : {}),
      },
    });

    if (request.method === "GET") return reply({ status: "ok", version: "4.0", sites: SITES.length });
    if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

    let data;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY) return reply({ error: "too_large" }, 413);
      data = JSON.parse(raw);
    } catch {
      return reply({ error: "invalid_payload" }, 400);
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) return reply({ error: "invalid_payload" }, 400);

    try {
      if (data.action === "login") {
        return reply(await rpc("obs_login", { p_password: String(data.password ?? "") }));
      }
      if (data.action === "getData") {
        return reply(await rpc("obs_data", {
          p_token: String(data.token ?? ""),
          p_sites: SITES.map((site) => site.key),
          p_since: parseSince(data.since),
        }));
      }
      const site = identifySite(origin, data.page || data.pathname);
      if (!site) return reply({ error: "unknown_site" }, 403);
      const result = await rpc("obs_track", { p_site: site, p: cleanPayload(data) });
      return result === "ok" ? reply({ status: "success" }) : reply({ error: "rate_limited" }, 429);
    } catch (err) {
      console.error("[observatory]", err);
      return reply({ error: "server_error" }, 500);
    }
  };
}
