// API rows → normalized pageview records. Pure functions, no DOM.
import { OWN_HOSTS } from "./sites.js";

export function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number" || typeof value === "string") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isNaN(n) || n < 0 ? null : n;
}

export function normalizeDeviceType(value) {
  if (!value) return "Unknown";
  const s = String(value).toLowerCase();
  if (s.includes("tablet") || s.includes("ipad")) return "Tablet";
  if (s.includes("mobile")) return "Mobile";
  if (s.includes("desktop")) return "Desktop";
  return "Unknown";
}

export function extractPath(url) {
  if (!url) return "";
  try {
    return new URL(url).pathname || "";
  } catch {
    return "";
  }
}

const text = (value) => String(value ?? "");

export function normalizeRow(row, siteKey) {
  const ts = parseDate(row?.timestamp);
  if (!ts) return null;
  const url = text(row.page);
  const deviceType = normalizeDeviceType(row.deviceType);
  return {
    siteKey,
    ts,
    url,
    path: text(row.pathname) || extractPath(url),
    referrer: text(row.referrer),
    timezone: text(row.timezone),
    timezoneOffset: toNumberSigned(row.timezoneOffset),
    os: text(row.os),
    browser: text(row.browser),
    deviceType,
    isMobile: deviceType === "Mobile",
    language: text(row.language),
    connectionType: text(row.connectionType),
    loadTime: toNumber(row.loadTime),
    utmSource: text(row.utmSource),
    utmMedium: text(row.utmMedium),
    utmCampaign: text(row.utmCampaign),
    utmTerm: text(row.utmTerm),
    utmContent: text(row.utmContent),
    pageTitle: text(row.pageTitle),
    screenOrientation: text(row.screenOrientation),
    prefersColorScheme: text(row.prefersColorScheme),
    // Only imported history has it; the current snippet does not identify visitors.
    returning: typeof row.returning === "boolean" ? row.returning : undefined,
  };
}

// timezoneOffset is minutes WEST of UTC (Date#getTimezoneOffset semantics) and may be negative.
function toNumberSigned(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

export function normalizeSiteRows(site, rows) {
  if (!site || !Array.isArray(rows)) return [];
  return rows.map((row) => normalizeRow(row, site.key)).filter(Boolean);
}

// Columnar payload ({headers, values}) → array of objects, without touching the input.
export function columnarToObjects(headers, values) {
  if (!Array.isArray(headers) || !Array.isArray(values)) return [];
  return values.map((cells) => {
    const obj = {};
    headers.forEach((header, i) => {
      if (header) obj[header] = cells[i];
    });
    return obj;
  });
}

export function dedupeKey(row) {
  return `${row.siteKey}|${row.ts.toISOString()}|${row.path || row.url || ""}`;
}

export function dedupeRows(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (!row || !row.ts) continue;
    const key = dedupeKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

export function sortByTime(rows) {
  return [...rows].sort((a, b) => a.ts - b.ts);
}

export function normalizeReferrer(value) {
  if (!value || value === "direct" || value === "Direct") return "Direct";
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return String(value);
  }
}

const SEARCH_HOSTS = /(google\.|bing\.com|duckduckgo\.com|yahoo\.|yandex\.|baidu\.com|ecosia\.org)/i;
const SOCIAL_HOSTS = /(linkedin\.|instagram\.com|facebook\.com|fb\.com|twitter\.com|x\.com|t\.co$|whatsapp\.com|youtube\.com|youtu\.be|reddit\.com|threads\.net|tiktok\.com|telegram)/i;
const AI_HOSTS = /(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google|copilot\.microsoft)/i;

// Acquisition channel derived from the referrer host (no personal data involved).
export function referrerGroup(value) {
  const host = normalizeReferrer(value);
  if (host === "Direct") return "Direto";
  if (OWN_HOSTS.includes(host)) return "Interno";
  if (host.endsWith("github.io") || host === "github.com") return "GitHub";
  if (SEARCH_HOSTS.test(host)) return "Busca";
  if (SOCIAL_HOSTS.test(host)) return "Social";
  if (AI_HOSTS.test(host)) return "IA";
  return "Outros";
}
