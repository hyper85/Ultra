/* Free training: a session is a sport, a name and exercises with sets. Pure functions; Train.jsx shows them.
   - A running session lives on the device (localStorage "ultraplan-session") until it is saved or thrown away.
   - Saved, it is an ordinary activity (source "Manuel", real start time) with `sport`, `title` and `sets`, so it syncs,
     counts as load and can be deleted like every other session. sets = [{ n, id?, s: [[a, b], …] }] (done sets only).
   - A template ("Mine pas") is p.workouts = [{ id, name, sport, ex: [{ n, id?, s: [[a, b], …] }] }].
   What a and b mean follows the sport (sports.js SCHEMAS). */
import { cleanFloors } from "./floors.js";
import { kind, ymd, parseLocal, addDays, mondayOf } from "./import.js";
import { SPORTS, SCHEMAS, GROUPS, findSport } from "./sports.js";
import { addLift, liftKg } from "./lifts.js";

export const WORKOUT_KEEP = 60, EX_MAX = 30, SET_MAX = 60;
// "62,5" → 62.5; "" or text → null
export const num = (v) => { const s = String(v ?? "").trim().replace(",", "."); const n = +s; return s !== "" && Number.isFinite(n) && n >= 0 ? n : null; };
// "2:05" → 125 seconds, "1:02:05" → 3725; "95" → 95 seconds; anything else → null
export const secs = (v) => { const s = String(v ?? "").trim().replace(",", "."); if (/^\d+(\.\d+)?$/.test(s)) return +s; const m = s.match(/^(?:(\d+):)?(\d{1,3}):(\d{2})(?:\.\d+)?$/); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] : null; };
export const mmss = (s) => { const x = Math.max(0, Math.round(s)); const h = Math.floor(x / 3600), m = Math.floor((x % 3600) / 60), r = String(x % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`; };
const r1 = (x) => Math.round(x * 10) / 10;
const rid = (now) => `${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const cut = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/* newSession({ sport, name, ex, custom }, now) → a session with every set open. An exercise without sets gets one. */
export function newSession({ sport, name = "", ex = [], custom = [], tpl = null, rest = null }, now = Date.now()) {
  const sp = findSport(sport, custom) || findSport("strength"); const blank = SCHEMAS[sp.s].start;
  return { id: rid(now), sport: sp.k, name: cut(name, 60), start: now, tpl, ...(rest > 0 ? { rest } : {}), ex: ex.map((e) => ({ n: cut(e.n, 60), ...(e.id ? { id: e.id } : {}), sets: (e.s?.length ? e.s : [blank]).map(([a, b]) => ({ a: String(a ?? ""), b: String(b ?? ""), done: false })) })) };
}
export const addExercise = (ses, n, custom = [], id) => ({ ...ses, ex: [...ses.ex, { n: cut(n, 60), ...(id ? { id } : {}), sets: [{ a: SCHEMAS[(findSport(ses.sport, custom) || SPORTS[1]).s].start[0], b: SCHEMAS[(findSport(ses.sport, custom) || SPORTS[1]).s].start[1], done: false }] }].slice(0, EX_MAX) });
export const setSet = (ses, i, j, patch) => ({ ...ses, ex: ses.ex.map((e, x) => (x !== i ? e : { ...e, sets: e.sets.map((s, y) => (y !== j ? s : { ...s, ...patch })) })) });
export const addSet = (ses, i) => ({ ...ses, ex: ses.ex.map((e, x) => { if (x !== i || e.sets.length >= SET_MAX) return e; const l = e.sets[e.sets.length - 1] || { a: "", b: "" }; return { ...e, sets: [...e.sets, { a: l.a, b: l.b, done: false }] }; }) });
export const dropSet = (ses, i, j) => ({ ...ses, ex: ses.ex.map((e, x) => (x !== i ? e : { ...e, sets: e.sets.filter((_, y) => y !== j) })).filter((e) => e.sets.length) });
export const progressOf = (ses) => { const all = ses.ex.flatMap((e) => e.sets); return { done: all.filter((s) => s.done).length, total: all.length }; };
const doneSets = (ses) => ses.ex.map((e) => ({ n: e.n, ...(e.id ? { id: e.id } : {}), s: e.sets.filter((s) => s.done).map((s) => [s.a.trim(), s.b.trim()]) })).filter((e) => e.s.length);

// Kilometres of a session: the km column, or metres / 1000. Null for sports without a distance.
export function sessionKm(sets, schema) {
  const all = sets.flatMap((e) => e.s);
  if (schema === "dist") return Math.round(all.reduce((x, [a]) => x + (num(a) || 0), 0) * 100) / 100;
  if (schema === "swim") return Math.round(all.reduce((x, [a]) => x + (num(a) || 0), 0) / 10) / 100;
  return null;
}
/* suggestMin(session) → the minutes to propose when it ends: the clock, or the minutes typed in the sets when they say
   more (a session typed in afterwards). A clock over four hours was forgotten: then nothing is proposed. */
export function suggestMin(ses, custom = [], now = Date.now()) {
  if (ses.min) return ses.min;
  const s = findSport(ses.sport, custom)?.s; const all = doneSets(ses).flatMap((e) => e.s);
  const typed = Math.round(s === "rounds" || s === "time" ? all.reduce((x, [a]) => x + (String(a).includes(":") ? (secs(a) || 0) / 60 : num(a) || 0), 0) : s === "dist" ? all.reduce((x, [, b]) => x + (num(b) || 0), 0) : 0);
  const clock = Math.round((now - ses.start) / 60000);
  if (clock > 240) return typed || null;
  return Math.max(1, clock, typed);
}
/* finishSession(session, { min, rpe, day, custom }) → the activity to store. The id is the session's own, so two
   sessions of the same sport on one day are two sessions. day: when it was done, if not on the day it was started. */
export function finishSession(ses, { min, rpe, day, floors, custom = [] } = {}) {
  const sp = findSport(ses.sport, custom) || findSport("strength"); const sets = doneSets(ses); const km = sessionKm(sets, sp.s) || 0;
  let d = new Date(ses.start); const m = Math.max(1, Math.round(+min || 0));
  if (day && day !== ymd(d)) { const x = parseLocal(day); x.setHours(d.getHours(), d.getMinutes(), 0, 0); d = x; }
  const name = ses.name || "";
  return { id: `w-${ses.id}`, date: d.toISOString(), day: ymd(d), km, min: m, hr: null, type: sp.type, kind: kind(sp.type), name: name || sp.n, source: "Manuel", file: "",
    sport: sp.k, ...(name ? { title: name } : {}), ...(sp.custom ? { label: sp.n } : {}), ...(sets.length ? { sets } : {}), ...(cleanFloors(floors) ? { floors: cleanFloors(floors) } : {}), ...(+rpe >= 1 && +rpe <= 10 ? { rpe: Math.round(+rpe) } : {}) };
}
// A stored session back on the bench ("Ret"): every set ticked, minutes and RPE kept.
export const reopen = (a) => ({ id: a.id.replace(/^w-/, ""), of: a.id, sport: a.sport, name: a.title || "", start: new Date(a.date).getTime(), min: a.min || null, rpe: a.rpe || null, ...(a.floors ? { floors: a.floors } : {}), tpl: null, ex: (a.sets || []).map((e) => ({ n: e.n, ...(e.id ? { id: e.id } : {}), sets: e.s.map(([x, y]) => ({ a: String(x), b: String(y), done: true })) })) });
/* liftsAfter(lifts, act) → the strength log with the heaviest set of every exercise of the session on that day (a
   heavier weight already logged that day stays). Only sessions in kilos. */
export function liftsAfter(lifts, act, custom = []) {
  if (findSport(act.sport, custom)?.s !== "kg") return lifts || {};
  return (act.sets || []).reduce((l, e) => {
    const top = Math.max(0, ...e.s.map(([a]) => liftKg(a) || 0)); if (!top) return l; const k = e.id || e.n;
    const now = (Array.isArray(l?.[k]) ? l[k] : []).find(([d]) => d === act.day)?.[1] || 0;
    return top > now ? addLift(l, k, act.day, top) : l;
  }, lifts || {});
}
export const templateFrom = (ses, name, id) => ({ id: id || ses.id, name: cut(name || ses.name, 60), sport: ses.sport, ...(ses.rest > 0 ? { rest: ses.rest } : {}), ex: ses.ex.map((e) => ({ n: e.n, ...(e.id ? { id: e.id } : {}), s: e.sets.map((s) => [s.a, s.b]) })) });

// Kilos, metres and kilometres with the reader's decimal mark come from the screen; the summary of one exercise's sets.
export const setText = ([a, b], s) => s === "kg" ? `${a || "–"} kg${b ? ` × ${b}` : ""}` : s === "rounds" || s === "time" ? `${a || "–"} min${b ? ` · RPE ${b}` : ""}` : s === "swim" ? `${a || "–"} m${b ? ` · ${b}` : ""}` : s === "dist" ? `${a || "–"} km${b ? ` · ${b} min` : ""}` : `${a || "–"}–${b || "–"}`;

/* What sport an activity is, also for sessions from the watch (by its type). */
export function sportOf(a, custom = []) {
  if (a?.sport && findSport(a.sport, custom)) return a.sport;
  const k = kind(a?.type); const ty = String(a?.type || "").toLowerCase().replace(/[^a-z]/g, "");
  if (k === "run") return "run"; if (k === "hike") return "hike";
  const hit = SPORTS.find((s) => s.type.toLowerCase() === ty); if (hit) return hit.k;
  if (/swim|svøm/.test(ty)) return "swim"; if (/ride|bike|cycl|cykl/.test(ty)) return "ride"; if (/kickbox/.test(ty)) return "kickboxing"; if (/box/.test(ty)) return "boxing"; if (/martial|mma/.test(ty)) return "mma";
  if (/soccer|football/.test(ty)) return "football"; if (/row/.test(ty)) return "rowing"; if (/yoga|pilates/.test(ty)) return "yoga"; if (/highintensity|hiit/.test(ty)) return "hiit";
  if (/^workout|^cardio/.test(ty)) return null; // the watch did not say which sport
  return k === "strength" ? "strength" : null;
}
export const groupOf = (a, custom = []) => { const k = sportOf(a, custom); return k ? findSport(k, custom)?.g || "other" : "other"; };

/* The minutes a session adds to the week's total. A watch left running as "Workout" for the whole evening covers the
   run and the strength session recorded inside it: only the part no other session covers is counted. */
export function ownMinutes(a, sameDay) {
  if (!(a.min > 0)) return 0;
  if (sportOf(a) != null || a.source === "Manuel") return a.min;
  const s = new Date(a.date).getTime(), e = s + a.min * 60000;
  const spans = sameDay.filter((b) => b.id !== a.id && b.min > 0 && !(b.source === "Manuel" && !b.sport) && (sportOf(b) != null || b.min < a.min)).map((b) => { const bs = new Date(b.date).getTime(); return [Math.max(s, bs), Math.min(e, bs + b.min * 60000)]; }).filter(([x, y]) => y > x).sort((x, y) => x[0] - y[0]);
  let covered = 0, end = s; for (const [x, y] of spans) { if (y > end) { covered += y - Math.max(x, end); end = y; } }
  return Math.max(0, Math.round(a.min - covered / 60000));
}
/* weeklyMinutes(acts, { today, weeks, custom }) → [{ key (Monday), total, by: { group: minutes } }], oldest first. */
export function weeklyMinutes(acts, { today, weeks = 6, custom = [] } = {}) {
  const mon = mondayOf(parseLocal(today)); const rows = Array.from({ length: weeks }, (_, i) => ({ key: ymd(addDays(mon, -7 * (weeks - 1 - i))), total: 0, by: {} })); const at = Object.fromEntries(rows.map((r) => [r.key, r]));
  const byDay = {}; for (const a of Object.values(acts || {})) if (a?.day <= today) (byDay[a.day] ||= []).push(a);
  for (const [day, list] of Object.entries(byDay)) { const r = at[ymd(mondayOf(parseLocal(day)))]; if (!r) continue; for (const a of list) { const m = ownMinutes(a, list); if (m > 0) { const g = groupOf(a, custom); r.by[g] = (r.by[g] || 0) + m; r.total += m; } } }
  return rows;
}
export const groupsIn = (rows) => GROUPS.filter(([g]) => rows.some((r) => r.by[g] > 0));

const exKey = (e) => String(e.id || e.n || "").toLowerCase();
/* lastTime(acts, sport, exercise, before) → { day, s } of the newest earlier session of that sport with that exercise. */
export function lastTime(acts, sport, ex, before) {
  const k = exKey(ex); let best = null;
  for (const a of Object.values(acts || {})) if (a?.sport === sport && Array.isArray(a.sets) && (!before || new Date(a.date).getTime() < before)) { const hit = a.sets.find((e) => exKey(e) === k); if (hit && (!best || a.date > best.date)) best = { date: a.date, day: a.day, s: hit.s }; }
  return best;
}
/* sportRecords(acts) → the best of each sport except running (records.js has that): heaviest set, most rounds in one
   session, best pace per 100 m, longest distance, longest session. [{ sport, what, value, day, name? }] */
export function sportRecords(acts, custom = []) {
  const out = {}; const put = (sport, what, value, better, a, name) => { const k = `${sport}|${what}`; if (value > 0 && (!out[k] || better(value, out[k].value))) out[k] = { sport, what, value, day: a.day, ...(name ? { name } : {}) }; };
  const more = (x, y) => x > y, less = (x, y) => x < y;
  for (const a of Object.values(acts || {})) {
    const k = a && sportOf(a, custom); if (!k || k === "run" || k === "hike") continue; const s = findSport(k, custom).s;
    if (s === "rounds" && a.sets) put(k, "rounds", a.sets.reduce((n, e) => n + e.s.length, 0), more, a);
    else if (s === "kg" && a.sets) for (const e of a.sets) for (const [kg] of e.s) put(k, "kg", num(kg) || 0, more, a, e.id || e.n);
    else if (s === "swim") { if (a.sets) for (const e of a.sets) for (const [m, tm] of e.s) { const M = num(m), T = secs(tm); if (M >= 50 && T > 0) put(k, "p100", Math.round((T / M) * 100), less, a); } put(k, "km", a.km || 0, more, a); }
    else if (s === "dist") put(k, "km", a.km || 0, more, a);
    if (!["kg", "rounds"].includes(s) || !a.sets) { if (s === "score" || s === "time") put(k, "min", a.min || 0, more, a); }
  }
  return Object.values(out).sort((x, y) => (x.day < y.day ? 1 : -1));
}

// Stored data that is not a set list, a template or a sport is dropped entry by entry (sanitize.js).
const cleanEx = (v) => (Array.isArray(v) ? v : []).filter((e) => e && typeof e.n === "string" && Array.isArray(e.s)).slice(0, EX_MAX).map((e) => ({ n: cut(e.n, 60), ...(typeof e.id === "string" ? { id: cut(e.id, 80) } : {}), s: e.s.filter((x) => Array.isArray(x)).slice(0, SET_MAX).map(([a, b]) => [cut(a, 10), cut(b, 10)]) }));
export const cleanSets = (v) => cleanEx(v).filter((e) => e.s.length);
export const cleanWorkouts = (v) => (Array.isArray(v) ? v : []).filter((w) => w && typeof w.id === "string" && typeof w.name === "string" && typeof w.sport === "string").slice(0, WORKOUT_KEEP).map((w) => ({ id: cut(w.id, 40), name: cut(w.name, 60), sport: cut(w.sport, 40), ...(w.rest > 0 && w.rest <= 600 ? { rest: Math.round(w.rest) } : {}), ex: cleanEx(w.ex) }));
export const cleanSports = (v) => (Array.isArray(v) ? v : []).filter((x) => x && /^x-[a-z0-9-]{1,40}$/.test(x.k || "") && typeof x.n === "string" && x.n.trim() && SCHEMAS[x.s]).slice(0, 40).map((x) => ({ k: x.k, n: cut(x.n, 40), s: x.s }));
export const cleanSession = (v) => (v && typeof v.id === "string" && typeof v.sport === "string" && Number.isFinite(v.start) && Array.isArray(v.ex) && v.ex.every((e) => e && typeof e.n === "string" && Array.isArray(e.sets) && e.sets.every((s) => s && typeof s.a === "string" && typeof s.b === "string")) ? v : null);
export const newSport = (n, s, now = Date.now()) => ({ k: `x-${rid(now)}`, n: cut(n, 40), s: SCHEMAS[s] ? s : "time" });
