// Reflexive Thematic Analysis Canvas — per-browser preferences (localStorage)
// MIT License · https://github.com/jdaeyun/reflexive-thematic-analysis-canvas
// Loaded right after version.js, because i18n.js already reads the language setting at load time.
// Always go through lsGet / lsSet / lsRemove, never `localStorage` directly: in a private window, with site data
// blocked, or on some file:// set-ups even reading localStorage throws, and the app must still start.
// Only display preferences live here (tab, language, column width …). Project data belongs in IndexedDB.
// ta_canvas.html?demo opens the demo: an analysis of the fictional practice data, in its own database (core.js) and with
// its own preferences (the keys below get a prefix), so it never touches the researcher's own project.
const DEMO_MODE = (() => { try { return new URLSearchParams(location.search).has('demo'); } catch (e) { return false; } })();
const lsKey = key => (DEMO_MODE ? `demo:${key}` : key);
function lsGet(key, fallback = null) {
  try { const v = localStorage.getItem(lsKey(key)); return v === null ? fallback : v; } catch (e) { return fallback; }
}
function lsSet(key, value) {
  try { localStorage.setItem(lsKey(key), String(value)); } catch (e) { /* storage blocked */ }
}
function lsRemove(key) {
  try { localStorage.removeItem(lsKey(key)); } catch (e) { /* storage blocked */ }
}
