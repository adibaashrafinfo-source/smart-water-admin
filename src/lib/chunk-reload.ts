// After a new version is deployed, a browser tab that was open before can still ask for page files (chunks) that no
// longer exist. That shows as "This page didn't load". One automatic reload fetches the new version.
const KEY = "uh_chunk_reload_at";

export function isChunkError(e: unknown): boolean {
  const m = String((e as { message?: string } | null)?.message ?? e ?? "");
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk \d+ failed|Unable to preload CSS/i.test(m);
}

/** Reloads the page once (not again within 30 seconds, so a real problem cannot loop). Returns true when it reloads. */
export function reloadOnce(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const last = Number(window.sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch { /* storage blocked: reload once anyway */ }
  window.location.reload();
  return true;
}

if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (ev) => { if (reloadOnce()) ev.preventDefault(); });
}
