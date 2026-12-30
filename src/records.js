/* Personal records from the runner's own activities, and what the best recent run says about other distances.
   Pure functions over the activity store. */
import { kind, mondayOf, parseLocal, ymd, addDays } from "./import.js";

const r1 = (x) => Math.round(x * 10) / 10;
const paceOk = (a) => a.km >= 3 && a.min > 0 && a.min / a.km >= 2.5 && a.min / a.km <= 12; // outside this the GPS or the clock was wrong

/* records(acts, { includeHikes }) → { longest, week, vert, fastest, n } (each null when there is nothing to show):
   longest { km, day } · week { km, key } (Monday) · vert { m, day } · fastest { pace (min/km), km, day } over at least 5 km ·
   floors { n, day } on a stair session. */
export function records(acts = {}, { includeHikes = false } = {}) {
  const runs = Object.values(acts || {}).filter((a) => a && a.km > 0 && (kind(a.type) === "run" || (includeHikes && kind(a.type) === "hike")));
  const top = (xs, f) => xs.reduce((b, a) => (b == null || f(a) > f(b) ? a : b), null);
  const S = top(Object.values(acts || {}).filter((a) => a?.floors > 0), (a) => a.floors); // floors are typed on a stair session, not on a run
  const floors = S ? { n: S.floors, day: S.day } : null;
  if (!runs.length) return { longest: null, week: null, vert: null, fastest: null, floors, n: 0 };
  const L = top(runs, (a) => a.km);
  const weeks = {};
  for (const a of runs) { const k = ymd(mondayOf(parseLocal(a.day))); weeks[k] = (weeks[k] || 0) + a.km; }
  const wk = Object.entries(weeks).sort((a, b) => b[1] - a[1])[0];
  const climbs = runs.filter((a) => a.vert > 0);
  const V = top(climbs, (a) => a.vert);
  const fast = runs.filter((a) => kind(a.type) === "run" && a.km >= 5 && paceOk(a));
  const F = top(fast, (a) => -a.min / a.km);
  return {
    longest: { km: r1(L.km), day: L.day },
    week: { km: r1(wk[1]), key: wk[0] },
    vert: V ? { m: Math.round(V.vert), day: V.day } : null,
    fastest: F ? { pace: F.min / F.km, km: r1(F.km), day: F.day } : null,
    floors,
    n: runs.length,
  };
}

/* equivalents(acts, { today, days }) → what the runner's fastest runs of the last `days` (365) say about 5, 10, 21.1
   and 42.2 km, by Riegel's formula T2 = T1 × (D2 / D1)^1.06. Each distance takes the run that gives ITS best time,
   among runs between a fifth and twice that distance (the formula does not stretch further): a 5 km in 24:00 answers
   the 5 km, not an easy 8 km from last week. A year, not the last weeks: most recent runs are easy, and an estimate
   slower than a time the runner has actually run is simply wrong. Treadmill runs with incline are left out.
   → { rows: [{ km, min, basis: { km, min, day } }] } or null. */
export const riegel = (min, km, to) => min * Math.pow(to / km, 1.06);
export function equivalents(acts = {}, { today, days = 365 } = {}) {
  const from = today ? ymd(addDays(parseLocal(today), -(days - 1))) : "";
  const runs = Object.values(acts || {}).filter((a) => a && kind(a.type) === "run" && paceOk(a) && !(a.incline > 0) && (!today || (a.day >= from && a.day <= today)));
  const rows = [5, 10, 21.1, 42.2].map((d) => {
    const fit = runs.filter((a) => a.km >= d / 5 && a.km <= d * 2);
    if (!fit.length) return null;
    const best = fit.reduce((b, a) => (riegel(a.min, a.km, d) < riegel(b.min, b.km, d) ? a : b));
    return { km: d, min: riegel(best.min, best.km, d), basis: { km: r1(best.km), min: best.min, day: best.day } };
  }).filter(Boolean);
  return rows.length ? { rows } : null;
}

// 24.6 → "24:36", 112.2 → "1:52:12": race times need the seconds that fmtTime (h:mm) drops.
export const fmtRaceTime = (min) => { const s = Math.round(min * 60); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; const p = (n) => String(n).padStart(2, "0"); return h ? `${h}:${p(m)}:${p(x)}` : `${m}:${p(x)}`; };
