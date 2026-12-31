import { describe, it, expect } from "vitest";
import {
  normalizeRow, normalizeSiteRows, columnarToObjects, dedupeRows, toNumber,
  normalizeDeviceType, normalizeReferrer, referrerGroup, sortByTime,
} from "../../src/normalize.js";
import { siteOf } from "../../src/sites.js";

const lgpdRow = {
  site: "Serra do Mar",
  timestamp: "2026-09-04T13:05:00.000Z",
  timezone: "America/Sao_Paulo",
  timezoneOffset: 180,
  page: "https://avnergomes.github.io/serra-do-mar-webgis/mapa?x=1",
  pathname: "/serra-do-mar-webgis/mapa",
  referrer: "https://www.google.com/",
  pageTitle: "Serra · Mapa",
  language: "pt-BR",
  deviceType: "mobile",
  screenOrientation: "portrait",
  connectionType: "4g",
  loadTime: "1234",
  utmSource: "linkedin",
  utmMedium: "social",
  utmCampaign: "lancamento",
  utmTerm: "",
  utmContent: "",
  prefersColorScheme: "dark",
};

describe("normalizeRow", () => {
  it("maps the API columns", () => {
    const row = normalizeRow(lgpdRow, "serra-do-mar");
    expect(row.siteKey).toBe("serra-do-mar");
    expect(row.ts.toISOString()).toBe("2026-09-04T13:05:00.000Z");
    expect(row.path).toBe("/serra-do-mar-webgis/mapa");
    expect(row.deviceType).toBe("Mobile");
    expect(row.isMobile).toBe(true);
    expect(row.loadTime).toBe(1234);
    expect(row.timezoneOffset).toBe(180);
    expect(row.utmCampaign).toBe("lancamento");
    expect(row.prefersColorScheme).toBe("dark");
    expect(row.returning).toBeUndefined();
  });

  it("falls back to the url path and keeps imported-only fields", () => {
    const row = normalizeRow({ timestamp: "2026-01-01T00:00:00Z", page: "https://x.io/a/b", os: "iOS", returning: false }, "portfolio");
    expect(row.path).toBe("/a/b");
    expect(row.os).toBe("iOS");
    expect(row.returning).toBe(false);
  });

  it("drops rows without a parsable timestamp", () => {
    expect(normalizeRow({ page: "/" }, "d3d")).toBeNull();
    expect(normalizeRow({ timestamp: "not a date" }, "d3d")).toBeNull();
    expect(normalizeRow(null, "d3d")).toBeNull();
  });

  it("does not mutate the input row", () => {
    const input = { ...lgpdRow };
    normalizeRow(input, "serra-do-mar");
    expect(input).toEqual(lgpdRow);
  });
});

describe("helpers", () => {
  it("toNumber / normalizeDeviceType", () => {
    expect(toNumber("-5")).toBeNull();
    expect(toNumber("12.5")).toBe(12.5);
    expect(normalizeDeviceType("iPad")).toBe("Tablet");
    expect(normalizeDeviceType("")).toBe("Unknown");
  });

  it("normalizeReferrer strips www and handles direct", () => {
    expect(normalizeReferrer("https://www.google.com/search?q=x")).toBe("google.com");
    expect(normalizeReferrer("direct")).toBe("Direct");
    expect(normalizeReferrer("")).toBe("Direct");
    expect(normalizeReferrer("garbage")).toBe("garbage");
  });

  it("referrerGroup classifies channels", () => {
    expect(referrerGroup("direct")).toBe("Direto");
    expect(referrerGroup("https://www.google.com/")).toBe("Busca");
    expect(referrerGroup("https://www.linkedin.com/feed/")).toBe("Social");
    expect(referrerGroup("https://chatgpt.com/")).toBe("IA");
    expect(referrerGroup("https://datageoparana.github.io/")).toBe("Interno");
    expect(referrerGroup("https://someone.github.io/x")).toBe("GitHub");
    expect(referrerGroup("https://example.org/")).toBe("Outros");
  });
});

describe("columnar + dedupe", () => {
  it("columnarToObjects builds objects and ignores empty headers", () => {
    const objects = columnarToObjects(["timestamp", "", "page"], [["2026-01-01T00:00:00Z", "x", "/a"], ["2026-01-02T00:00:00Z", "y", "/b"]]);
    expect(objects).toEqual([{ timestamp: "2026-01-01T00:00:00Z", page: "/a" }, { timestamp: "2026-01-02T00:00:00Z", page: "/b" }]);
    expect(columnarToObjects(null, null)).toEqual([]);
  });

  it("dedupeRows removes identical (site, ts, path) tuples and keeps order", () => {
    const site = siteOf("d3d");
    const rows = normalizeSiteRows(site, [
      { timestamp: "2026-01-01T00:00:00Z", pathname: "/" },
      { timestamp: "2026-01-01T00:00:00Z", pathname: "/" },
      { timestamp: "2026-01-01T00:00:00Z", pathname: "/x" },
    ]);
    expect(rows).toHaveLength(3);
    expect(dedupeRows(rows)).toHaveLength(2);
  });

  it("sortByTime returns a new sorted array", () => {
    const a = { ts: new Date("2026-01-02T00:00:00Z") };
    const b = { ts: new Date("2026-01-01T00:00:00Z") };
    const input = [a, b];
    const sorted = sortByTime(input);
    expect(sorted).toEqual([b, a]);
    expect(input[0]).toBe(a);
  });
});
