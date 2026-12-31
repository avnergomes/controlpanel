// Edge Function `observatory`: roteamento dos pageviews, limpeza do payload e respostas.
import { describe, expect, it, vi } from "vitest";
import { cleanPayload, createHandler, identifySite } from "../../supabase/functions/observatory/handler.js";
import { SITES } from "../../src/sites.js";

const GH = "https://avnergomes.github.io";
const PIAZADA = "https://piazada.pages.dev";
const post = (body, origin) => new Request("https://x.supabase.co/functions/v1/observatory", {
  method: "POST", headers: origin ? { origin } : {}, body: typeof body === "string" ? body : JSON.stringify(body),
});

describe("identifySite", () => {
  it.each(SITES.map((site) => [site.key, site.url]))("reconhece %s pela própria URL", (key, url) => {
    expect(identifySite(new URL(url).origin, url)).toBe(key);
  });
  it.each([
    ["rota e query", GH, `${GH}/serra-do-mar-webgis/en/?utm=1#/mapa`, "serra-do-mar"],
    ["sem barra final", GH, `${GH}/portfolio`, "portfolio"],
    ["só o pathname", GH, "/portfolio/x", "portfolio"],
    ["?ref= de outro site não desvia", GH, `${GH}/portfolio/?ref=${GH}/serra-do-mar-webgis/`, "portfolio"],
    ["caminho que só começa igual", GH, `${GH}/portfolio-teste/`, null],
    ["raiz do host sem site", GH, `${GH}/controlpanel/`, null],
    ["page vazio usa a raiz da origem", PIAZADA, "", "piazada"],
    ["page de outro host", PIAZADA, `${GH}/portfolio/`, null],
    ["prévia do mesmo provedor", "https://1a2b3c4d.piazada.pages.dev", "/", null],
    ["origem desconhecida", "https://evil.example.com", "/portfolio/", null],
    ["sem origem", "", `${GH}/portfolio/`, null],
  ])("%s", (_label, origin, page, expected) => {
    expect(identifySite(origin, page)).toBe(expected);
  });
});

describe("cleanPayload", () => {
  it("mantém só os campos anônimos, corta textos longos e valida números", () => {
    const out = cleanPayload({ pageTitle: "Pinhão & Aço", userAgent: "UA", ip: "1.2.3.4", timestamp: "2099-01-01", page: "x".repeat(900), timezoneOffset: -120, loadTime: "abc", utmTerm: "a\u0000b" });
    expect(out.pageTitle).toBe("Pinhão & Aço");
    expect(out.page).toHaveLength(500);
    expect(out.timezoneOffset).toBe(-120);
    expect(out.loadTime).toBeNull();
    expect(out.utmTerm).toBe("ab");
    for (const key of ["userAgent", "ip", "timestamp"]) expect(out).not.toHaveProperty(key);
  });
});

describe("handler", () => {
  it("grava o pageview no site certo", async () => {
    const rpc = vi.fn().mockResolvedValue("ok");
    const response = await createHandler(rpc)(post({ page: `${PIAZADA}/`, pageTitle: "Piazada" }, PIAZADA));
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("obs_track", { p_site: "piazada", p: expect.objectContaining({ pageTitle: "Piazada" }) });
  });
  it("recusa origem desconhecida, JSON inválido e corpo grande sem tocar no banco", async () => {
    const rpc = vi.fn();
    const handle = createHandler(rpc);
    expect((await handle(post({ page: "/" }, "https://evil.example.com"))).status).toBe(403);
    expect((await handle(post("{", PIAZADA))).status).toBe(400);
    expect((await handle(post("[]", PIAZADA))).status).toBe(400);
    expect((await handle(post({ page: "x".repeat(6000) }, PIAZADA))).status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("responde 429 no limite e 500 sem vazar o erro do banco", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await createHandler(async () => "limited")(post({}, PIAZADA))).status).toBe(429);
    const response = await createHandler(async () => { throw new Error("segredo interno"); })(post({}, PIAZADA));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("segredo");
  });
  it("só libera CORS para o painel e pede apenas os sites cadastrados", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: "unauthorized" });
    const handle = createHandler(rpc);
    const panel = await handle(post({ action: "getData", token: "t", since: "lixo" }, GH));
    expect(panel.headers.get("access-control-allow-origin")).toBe(GH);
    expect(rpc).toHaveBeenCalledWith("obs_data", { p_token: "t", p_sites: SITES.map((s) => s.key), p_since: null });
    const other = await handle(post({ action: "getData", token: "t" }, PIAZADA));
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});
