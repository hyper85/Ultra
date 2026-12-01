/* Deleted imported activities stay deleted. Strava re-sends the last 14 days on every sync, Garmin and a re-read file
   bring the same activity again, so "Slet" on an imported session used to last until the next sync.
   p.removed = { [activity id]: [start minute "2026-11-28T04:05", km] } – a tombstone per deleted imported activity
   (the newest REMOVED_KEEP). An incoming activity is dropped when its id is there, or when it is the same session
   from another source: the same start minute and the same km. A session typed by hand is never blocked – deleting it
   leaves no tombstone, and typing it again must work. Pure functions. */
export const REMOVED_KEEP = 300;
const minute = (a) => String(a?.date || "").slice(0, 16);
const km2 = (a) => Math.round((+a?.km || 0) * 100) / 100;

export function addRemoved(removed = {}, a) {
  if (!a?.id) return removed || {};
  const next = { ...(removed || {}) }; delete next[a.id]; next[a.id] = [minute(a), km2(a)]; // newest last
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - REMOVED_KEEP))) delete next[k];
  return next;
}
export function isRemoved(a, removed) {
  if (!a || !removed) return false;
  if (removed[a.id]) return true;
  if (a.source === "Manuel") return false;
  const m = minute(a), km = km2(a);
  return m.length === 16 && Object.values(removed).some((x) => Array.isArray(x) && x[0] === m && Math.abs((+x[1] || 0) - km) < 0.06);
}
export const dropRemoved = (acts, removed) => (removed && Object.keys(removed).length ? Object.fromEntries(Object.entries(acts || {}).filter(([, a]) => !isRemoved(a, removed))) : acts);
// Stored data that is not a tombstone list is dropped entry by entry (sanitize.js).
export function cleanRemoved(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, x]) => Array.isArray(x) && typeof x[0] === "string" && Number.isFinite(+x[1])).slice(-REMOVED_KEEP).map(([k, x]) => [k, [x[0], +x[1]]]));
}
