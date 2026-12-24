// Single registry of monitored sites. Sites that moved to the IDR server (Datageo hub,
// its ten panels and DGP Comando) are measured there; C2 Paraná was shut down. None is listed here.
// Everything else (navigation, colors, GitHub cross-reference, schemas) derives from this
// list. Order = display order inside groups.
//
// color: Okabe-Ito based, colorblind-safe, used only where sites are compared.
// kind:  which FIELD_SCHEMAS entry normalizes this site's spreadsheet rows.
// repo:  owner/name on GitHub (for the Repositórios view cross-reference).

export const GROUPS = Object.freeze([
  { key: "pessoal", label: "Pessoal" },
  { key: "institucional", label: "Institucional" },
  { key: "clientes", label: "Clientes" },
]);

export const SITES = Object.freeze([
  { key: "portfolio", name: "Portfólio", short: "Portfólio", code: "02", kind: "portfolio", color: "#ffb800", url: "https://avnergomes.github.io/portfolio/", repo: "avnergomes/portfolio", group: "pessoal" },
  { key: "serra-do-mar", name: "Serra do Mar WebGIS", short: "Serra do Mar", code: "17", kind: "lgpd", color: "#a3e635", url: "https://avnergomes.github.io/serra-do-mar-webgis/", repo: "avnergomes/serra-do-mar-webgis", group: "pessoal" },
  { key: "aguasegura", name: "Água Segura", short: "Água Segura", code: "18", kind: "lgpd", color: "#818cf8", url: "https://aguasegura.github.io/mapainterativo/", repo: "aguasegura/mapainterativo", group: "institucional" },
  { key: "cwbtopo", name: "CWB Topografia", short: "CWBTopo", code: "14", kind: "lgpd", color: "#b6a682", url: "https://cwbtopo.github.io/", repo: "cwbtopo/cwbtopo.github.io", group: "clientes" },
  { key: "dayane-psicologia", name: "Dayane Psicologia", short: "Dayane", code: "15", kind: "lgpd", color: "#84a98c", url: "https://dayanebuenogomes.github.io/", repo: "dayanebuenogomes/dayanebuenogomes.github.io", group: "clientes" },
  { key: "d3d", name: "D3D Inovação", short: "D3D", code: "16", kind: "lgpd", color: "#fb7185", url: "https://d3dinovacao.github.io/", repo: "d3dinovacao/d3dinovacao.github.io", group: "clientes" },
]);

// GitHub accounts scanned by the Repositórios view (public API, no token needed).
export const GITHUB_ACCOUNTS = Object.freeze([
  "avnergomes",
  "cwbtopo",
  "dayanebuenogomes",
  "d3dinovacao",
  "aguasegura",
]);

const BY_KEY = new Map(SITES.map((site) => [site.key, site]));
const BY_REPO = new Map(SITES.map((site) => [site.repo.toLowerCase(), site]));

export function siteOf(key) {
  return BY_KEY.get(key) || null;
}

export function siteByRepo(fullName) {
  return BY_REPO.get(String(fullName || "").toLowerCase()) || null;
}

export function sitesInGroup(groupKey) {
  return SITES.filter((site) => site.group === groupKey);
}

// Hostnames owned by the ecosystem: referrers from these count as "internal" traffic.
// The migrated hosts stay here so links coming from them are not counted as external.
const MIGRATED_HOSTS = ["datageoparana.github.io", "dgp-comando.github.io", "planejamento.177-220-151-134.sslip.io"];
export const OWN_HOSTS = Object.freeze(
  Array.from(new Set([...SITES.map((site) => new URL(site.url).hostname), ...MIGRATED_HOSTS])),
);
