// Runtime configuration. The API URL is public: every tracked site carries it in its snippet.
export const CONFIG = Object.freeze({
  apiUrl: "https://fialxjcsgywvvuxjxcly.supabase.co/functions/v1/observatory",
  // Polling: refresh while the tab is visible, pause when hidden, catch up on focus.
  pollMs: 120000,
  pollFirstMs: 45000,
  // Local cache of normalized rows (minutes) and GitHub metadata (minutes).
  cacheMinutes: 30,
  githubCacheMinutes: 30,
  // Reference time zone for hour-of-day analytics (owner's zone, not the viewer's).
  timeZone: "America/Sao_Paulo",
  // Rows shown in "latest" tables.
  maxLatest: 25,
  // Sites considered "silent" after this many days without a pageview.
  silentAfterDays: 14,
  // Localstorage keys (bump when the shape changes).
  cacheKey: "controlpanel-cache-v8",
  githubCacheKey: "controlpanel-github-v3",
  sessionKey: "controlpanel-session-token",
  notifyKey: "controlpanel-notify",
});

export function isLocalhost() {
  if (typeof location === "undefined") return false;
  return location.hostname === "localhost" || location.hostname === "127.0.0.1";
}

// Mock mode: only on localhost with ?mock=1, serves tests/fixtures instead of the API.
export function isMockMode() {
  if (!isLocalhost()) return false;
  try {
    return new URLSearchParams(location.search).get("mock") === "1";
  } catch {
    return false;
  }
}
