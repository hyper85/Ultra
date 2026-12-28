/* Syg: the plan pauses while the runner is ill and comes back gently.
   p.sick = { from: "YYYY-MM-DD" }                 – ill since `from`, the plan rests from that day on
   p.sick = { from, to: "YYYY-MM-DD" }             – healthy again on `to`: a return of as many days as the illness
                                                     lasted (at least 3, at most 14), first half at 50 %, then 75 %
   Rules (the usual return-after-illness advice, kept simple and explainable):
   - while ill: no running and no strength; the I dag card gives the neck rule instead of a session
   - in the return: no hard session, no back-to-back, the long run at most half of its plan, every run at the day's
     share of its plan (never under 3 km, never above the plan)
   - after the return the plan is as it was; missed km are never made up
   The week's own numbers are not changed: the app shows an adjusted copy, like the coach advice. Pure functions. */
import { ymd, parseLocal, addDays } from "./import.js";

export const RETURN = { min: 3, max: 14, first: 0.5, then: 0.75, long: 0.5, floor: 3 };
const days = (a, b) => Math.round((parseLocal(b) - parseLocal(a)) / 86400000);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/* sickState(sick, today) → null | { phase: "sick", from, day } | { phase: "return", from, to, len, day, end } */
export function sickState(sick, today) {
  if (!sick || !DAY.test(sick.from || "") || !DAY.test(today || "") || sick.from > today) return null;
  if (!DAY.test(sick.to || "")) return { phase: "sick", from: sick.from, day: days(sick.from, today) + 1 };
  if (sick.to < sick.from) return null;
  const len = Math.min(RETURN.max, Math.max(RETURN.min, days(sick.from, sick.to)));
  const end = ymd(addDays(parseLocal(sick.to), len)); // the first day back on the plan
  if (today >= end || today < sick.to) return today < sick.to ? { phase: "sick", from: sick.from, day: days(sick.from, today) + 1 } : null;
  return { phase: "return", from: sick.from, to: sick.to, len, day: days(sick.to, today) + 1, end };
}
// The share of the plan on a date in the return: 50 % in the first half, 75 % after.
export const returnShare = (st, date) => (days(st.to, date) < Math.ceil(st.len / 2) ? RETURN.first : RETURN.then);

/* applySick(row, st, weekKey) → the week as the app should show it, or null when no day of it is touched.
   row: a plan week (days Mon–Sun, longDay, qDay, sun, events); weekKey: its Monday. */
export function applySick(row, st, weekKey) {
  if (!row || !st) return null;
  const date = (i) => ymd(addDays(parseLocal(weekKey), i));
  const b2b = row.sun > 0 && row.longDay != null ? (row.longDay + 1) % 7 : null;
  const ev = row.events || {};
  let touched = false; let qDay = row.qDay;
  const out = row.days.map((v, i) => {
    const d = date(i);
    if (ev[i]) return v; // an event (a race the runner entered) is the runner's own decision
    if (d < st.from) return v;
    if (st.phase === "sick" || d < st.to) { if (v > 0) touched = true; if (i === row.qDay) qDay = null; return 0; }
    if (d >= st.end) return v;
    if (i === row.qDay) { qDay = null; touched = true; }
    if (!(v > 0)) return v;
    if (i === b2b) { touched = true; return 0; }
    const share = i === row.longDay ? Math.min(RETURN.long, returnShare(st, d)) : returnShare(st, d);
    const k = Math.min(v, Math.max(RETURN.floor, Math.round(v * share * 2) / 2));
    if (k !== v) touched = true;
    return k;
  });
  if (!touched) return null;
  const km = Math.round(out.reduce((a, b) => a + b, 0) * 10) / 10;
  return { ...row, days: out, km, target: row.km, lng: row.longDay != null && !ev[row.longDay] ? out[row.longDay] : row.lng, sun: b2b != null ? out[b2b] : 0, qDay,
    quality: qDay == null && row.qDay != null ? "Rolig – ingen hård session" : row.quality };
}
