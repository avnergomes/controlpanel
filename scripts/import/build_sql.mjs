// JSON das planilhas -> arquivos .sql com inserts repetíveis em obs.pageviews.
// Uso: node scripts/import/build_sql.mjs ENTRADA.json PASTA_SAIDA
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FIELD_SCHEMAS } from "./legacy/schemas.js";
import { dedupeRows, normalizeRow } from "./legacy/normalize.js";

const [input, outDir] = process.argv.slice(2);
const CHUNK = 500;
const MAX_TEXT = 500;

// Formato de coluna de cada planilha; os demais sites usam o snippet LGPD desde o início.
const KINDS = {
  datageoparana: "datageo", portfolio: "portfolio", "vbp-parana": "vbp", "precos-florestais": "precos",
  "precos-terras": "precos", "precos-diarios": "precos", "comexstat-parana": "comex", "emprego-agro-parana": "emprego",
};

const text = (value) => String(value ?? "").replaceAll("\u0000", "").slice(0, MAX_TEXT);

function toRecord(row) {
  return {
    site_key: row.siteKey, ts: row.ts.toISOString(), page: text(row.url), pathname: text(row.path || row.url),
    referrer: text(row.referrer), page_title: text(row.pageTitle), timezone: text(row.timezone), timezone_offset: row.timezoneOffset,
    language: text(row.language), device_type: row.deviceType === "Unknown" ? "" : row.deviceType.toLowerCase(),
    screen_orientation: text(row.screenOrientation), connection_type: text(row.connectionType), load_time: row.loadTime,
    utm_source: text(row.utmSource), utm_medium: text(row.utmMedium), utm_campaign: text(row.utmCampaign),
    utm_term: text(row.utmTerm), utm_content: text(row.utmContent), prefers_color_scheme: text(row.prefersColorScheme),
    os: text(row.os), browser: text(row.browser), returning_visitor: row.returning ?? null,
  };
}

const sheets = JSON.parse(readFileSync(input, "utf8"));
const records = [];
const report = [];
for (const [key, tabs] of Object.entries(sheets)) {
  const kind = KINDS[key] || "lgpd";
  const read = tabs.flatMap((t) => t.rows);
  const parsed = read.map((row) => normalizeRow(row, key, kind, FIELD_SCHEMAS[kind])).filter(Boolean);
  const unique = dedupeRows(parsed);
  const times = unique.map((row) => row.ts.getTime());
  report.push({
    site: key, lidas: read.length, sem_data: read.length - parsed.length, repetidas: parsed.length - unique.length,
    importar: unique.length, de: new Date(Math.min(...times)).toISOString(), ate: new Date(Math.max(...times)).toISOString(),
  });
  records.push(...unique.map(toRecord));
}

mkdirSync(outDir, { recursive: true });
const columns = Object.keys(records[0]);
const TYPES = { ts: "timestamptz", timezone_offset: "numeric", load_time: "numeric", returning_visitor: "boolean" };
const shape = columns.map((c) => `${c} ${TYPES[c] || "text"}`).join(", ");
let files = 0;
for (let i = 0; i < records.length; i += CHUNK) {
  const json = JSON.stringify(records.slice(i, i + CHUNK));
  if (json.includes("$obs$")) throw new Error("delimitador $obs$ presente nos dados");
  files += 1;
  const sql = [
    `insert into obs.pageviews (${columns.join(", ")})`,
    `select ${columns.join(", ")} from jsonb_to_recordset($obs$${json}$obs$::jsonb) as r(${shape})`,
    "on conflict on constraint pageviews_dedupe do nothing;",
  ].join("\n");
  writeFileSync(join(outDir, `pageviews_${String(files).padStart(3, "0")}.sql`), sql);
}
writeFileSync(join(outDir, "relatorio.json"), JSON.stringify(report, null, 2));
console.table(report);
console.log(`${records.length} registros em ${files} arquivo(s)`);
