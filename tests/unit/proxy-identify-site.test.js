// Roteamento do tracking no proxy Apps Script (server/proxy.gs): qual planilha recebe cada evento.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const source = readFileSync(fileURLToPath(new URL("../../server/proxy.gs", import.meta.url)), "utf8");
const gas = vm.createContext({});
vm.runInContext(source, gas);

const keyOf = (page, origin) => gas.identifySite_({ page, origin })?.key ?? null;
const HUB = "https://datageoparana.github.io";
const OLD = "https://avnergomes.github.io";

describe("identifySite_", () => {
  it.each([
    ["painel no host novo (href completo)", `${HUB}/vbp-parana/`, HUB, "vbp-parana"],
    ["painel no host antigo (legado)", `${OLD}/vbp-parana/`, OLD, "vbp-parana"],
    ["painel com rota e query", `${HUB}/saude-parana/#/mapa?ano=2024`, HUB, "saude-parana"],
    ["painel sem barra final", `${HUB}/precos-de-terras`, HUB, "precos-terras"],
    ["?ref= apontando outro painel não desvia", `${HUB}/censo-parana/?ref=datageoparana.github.io/vbp-parana/`, HUB, "censo-parana"],
    ["hub raiz (pathname)", "/", HUB, "datageoparana"],
    ["hub com hash", "/index.html#placas", HUB, "datageoparana"],
    ["hub com ?ref= de painel", "/?ref=datageoparana.github.io%2Fvbp-parana%2F", HUB, "datageoparana"],
    ["portfolio continua no host antigo", `${OLD}/portfolio/`, OLD, "portfolio"],
    ["caminho que só começa igual não casa", `${HUB}/vbp-parana-teste/`, HUB, "datageoparana"],
    ["page vazio usa a origem", "", HUB, "datageoparana"],
    ["A Taberna", "https://taberna-wqsf.onrender.com/", "https://taberna-wqsf.onrender.com", "taberna"],
    ["Pinhão & Aço", "https://pinhao-e-aco.avnerpaesgomes.workers.dev/", "https://pinhao-e-aco.avnerpaesgomes.workers.dev", "pinhao-e-aco"],
    ["Piazada", "https://piazada.pages.dev/", "https://piazada.pages.dev", "piazada"],
    ["origem desconhecida", "/x/", "https://evil.example.com", null],
  ])("%s", (_label, page, origin, expected) => {
    expect(keyOf(page, origin)).toBe(expected);
  });

  it("aceita a origem nova", () => {
    expect(gas.isAllowedOrigin_(HUB)).toBe(true);
  });

  it("aceita os três jogos e recusa vizinhos no mesmo provedor", () => {
    for (const host of ["taberna-wqsf.onrender.com", "pinhao-e-aco.avnerpaesgomes.workers.dev", "piazada.pages.dev"]) expect(gas.isAllowedOrigin_(`https://${host}`)).toBe(true);
    expect(gas.isAllowedOrigin_("https://taberna.pages.dev")).toBe(false);
    expect(gas.isAllowedOrigin_("https://1a2b3c4d.piazada.pages.dev")).toBe(false);
  });
});
