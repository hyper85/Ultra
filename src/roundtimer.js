/* The round timer (Træning, sports counted in rounds): pure time arithmetic; RoundTimer.jsx shows and sounds it.
   timer = { segs: [{ k: "prep" | "work" | "rest", secs, i?, j? }], t0, paused }. i and j point at the session's exercise
   and set. t0 is when the first segment began (moved forward by pauses); paused holds the seconds gone while it stands
   still. All from the clock, so a throttled or reloaded page is never behind. */
import { num, secs } from "./workouts.js";

export const PREP = 10, WARN = 10, ROUND_MIN = 10, ROUND_MAX = 1800, REST_MAX = 600;
// A round's length as it stands in the set: "3" and "2,5" are minutes, "0:40" is a time.
export const roundSecs = (a) => { const s = String(a ?? "").includes(":") ? secs(a) : num(a) == null ? null : num(a) * 60; return s > 0 ? Math.min(ROUND_MAX, Math.max(ROUND_MIN, Math.round(s))) : null; };
// The other way: whole minutes as "3", the rest as "2:30" and "0:40".
export const roundText = (s) => (s % 60 === 0 ? String(s / 60) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
// One press on − or +: 10 s steps under a minute, 30 s from there.
export const step = (s, dir, min, max) => Math.min(max, Math.max(min, s + dir * (s < 60 || (s === 60 && dir < 0) ? 10 : 30)));

/* The rounds still open, in order. A round without a length takes the one before it, or 3 minutes. */
export function openRounds(ses) {
  const out = []; let len = 180;
  ses.ex.forEach((e, i) => e.sets.forEach((s, j) => { len = roundSecs(s.a) || len; if (!s.done) out.push({ k: "work", secs: len, i, j }); }));
  return out;
}
export function makeTimer(ses, rest, now) {
  const w = openRounds(ses); if (!w.length) return null;
  return { segs: [{ k: "prep", secs: PREP }, ...w.flatMap((r, n) => (n && rest > 0 ? [{ k: "rest", secs: rest }, r] : [r]))], t0: now, paused: null };
}
const total = (tm) => tm.segs.reduce((x, s) => x + s.secs, 0);
export const gone = (tm, now) => (tm.paused != null ? tm.paused : Math.max(0, (now - tm.t0) / 1000));
/* where(timer, now) → { idx, seg, left (whole seconds), over, round, rounds }. round counts from 1; in prep and rest it
   is the round that comes next. */
export function where(tm, now) {
  const g = gone(tm, now); const rounds = tm.segs.filter((s) => s.k === "work").length; let t = 0;
  for (let idx = 0; idx < tm.segs.length; idx++) {
    const seg = tm.segs[idx];
    if (g < t + seg.secs) return { idx, seg, left: Math.ceil(t + seg.secs - g), over: false, round: tm.segs.slice(0, idx + (seg.k === "work" ? 1 : 0)).filter((s) => s.k === "work").length + (seg.k === "work" ? 0 : 1), rounds };
    t += seg.secs;
  }
  return { idx: tm.segs.length, seg: null, left: 0, over: true, round: rounds, rounds };
}
export const pause = (tm, now) => (tm.paused != null || where(tm, now).over ? tm : { ...tm, paused: gone(tm, now) });
export const resume = (tm, now) => (tm.paused == null ? tm : { ...tm, t0: now - tm.paused * 1000, paused: null });
// On to the next segment; standing still it stays standing still.
export function skip(tm, now) {
  const w = where(tm, now); if (w.over) return tm;
  const end = tm.segs.slice(0, w.idx + 1).reduce((x, s) => x + s.secs, 0);
  return tm.paused != null ? { ...tm, paused: end } : { ...tm, t0: now - end * 1000 };
}
/* The rounds that are over get their tick; nothing else in the session is touched. */
export function tickDone(ses, now) {
  const w = where(ses.timer, now); const over = ses.timer.segs.slice(0, w.idx).filter((s) => s.k === "work" && ses.ex[s.i]?.sets[s.j] && !ses.ex[s.i].sets[s.j].done);
  if (!over.length) return ses;
  return { ...ses, ex: ses.ex.map((e, i) => ({ ...e, sets: e.sets.map((s, j) => { const r = over.find((o) => o.i === i && o.j === j); return r ? { ...s, a: s.a || roundText(r.secs), done: true } : s; }) })) };
}
/* The sounds, in seconds from the start: a bell when a round starts, a clapper 10 s before it ends (rounds of 30 s or
   more), two bells when it ends, three after the last one, and a beep on each of the last 3 seconds before a round. */
export function cues(tm) {
  const out = []; let t = 0; const lastWork = tm.segs.reduce((x, s, i) => (s.k === "work" ? i : x), -1);
  tm.segs.forEach((s, i) => {
    if (s.k === "work") { out.push({ at: t, k: "start" }); if (s.secs >= 3 * WARN) out.push({ at: t + s.secs - WARN, k: "warn" }); if (i === lastWork) out.push({ at: t + s.secs, k: "over" }); else if (tm.segs[i + 1].k === "rest") out.push({ at: t + s.secs, k: "end" }); }
    else for (const n of [3, 2, 1]) if (s.secs > n) out.push({ at: t + s.secs - n, k: "beep" });
    t += s.secs;
  });
  return out;
}
/* A timer read back from the device. One that ran out over an hour ago is dropped without a tick: the app was closed, and
   nobody knows whether the rounds were done. */
export const STALE = 3600;
export const cleanTimer = (v, ses, now) => (v && Array.isArray(v.segs) && v.segs.length > 1 && v.segs.length < 4000 && Number.isFinite(v.t0) && (v.paused == null || Number.isFinite(v.paused)) && v.segs.every((s) => s && s.secs > 0 && (s.k === "prep" || s.k === "rest" || (s.k === "work" && ses.ex[s.i]?.sets[s.j]))) && (v.paused != null || (now - v.t0) / 1000 < total(v) + STALE) ? { segs: v.segs, t0: v.t0, paused: v.paused ?? null } : null);
export const lengthOf = total;
/* setRounds(session, n, secs) → the first exercise with n rounds of that length (a session with one exercise). Rounds
   already ticked stay as they are and count in n. */
export function setRounds(ses, n, len) {
  const e = ses.ex[0]; const done = e.sets.filter((s) => s.done); const rpe = e.sets.find((s) => !s.done)?.b || "";
  const open = Math.max(0, n - done.length);
  return { ...ses, ex: [{ ...e, sets: [...done, ...Array.from({ length: open }, () => ({ a: roundText(len), b: rpe, done: false }))] }, ...ses.ex.slice(1)] };
}
