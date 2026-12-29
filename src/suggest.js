/* Forslag til dagens styrke. Two layers, so it works offline and never oversteps:
   1. frame(): the rules – how much the body should get today (Dagsform: resting HR, sleep, HRV, load; illness), whether
      the legs may be trained (long run, hard session or event yesterday, today or tomorrow), and what is due (days since
      legs, upper body, back and core). build() turns it into a session with the kilos from the strength log.
   2. The AI (api/coach.js, mode "workout") may propose another session, but only through fitWorkout(): exercises from the
      runner's own list, no more sets or kilos than the frame allows, no leg work on a guarded day.
   A suggestion only ever becomes a session the runner starts; the plan's weeks are never changed. Pure functions. */
import { parseLocal, addDays, ymd } from "./import.js";
import { doseFor, patternOf, variantsOf } from "./strength.js";
import { foldAlias, liftInfo } from "./lifts.js";

export const FOCUS = [["legs", "Ben"], ["upper", "Overkrop"], ["back", "Ryg og core"], ["full", "Hele kroppen"], ["light", "Let core"]];
export const GROUP3 = [["legs", "Ben"], ["back", "Ryg og core"], ["upper", "Overkrop"]];
const GROUP = { squat: "legs", hinge: "legs", single: "legs", calf: "legs", hip: "legs", hop: "legs", push: "upper", press: "upper", curl: "upper", pull: "back", back: "back", core: "back", carry: "back" };
export const groupOfExercise = (name) => GROUP[patternOf(name)] || null;
// What tires the legs before a run: calves and hips are small work, but they stay out of a guarded day too.
const LEGS = new Set(Object.keys(GROUP).filter((k) => GROUP[k] === "legs"));
const BODYWEIGHT = new Set(["core", "hop", "hip", "back"]);
const RECIPE = {
  legs: ["squat", "hinge", "single", "calf", "hip", "core"],
  upper: ["push", "pull", "press", "core", "curl", "carry"],
  back: ["pull", "back", "core", "carry", "core", "pull"],
  full: ["squat", "push", "hinge", "pull", "core", "calf"],
  light: ["core", "back", "core", "core"],
};
export const LENGTHS = [["short", "Kort", 3], ["normal", "Normal", 4], ["long", "Lang", 6]];
export const REST_UNDER = 30; // Dagsform below this: rest, not even easy core
const EVENT_NEAR = 4; // days before a race or event with no leg work
const daysBetween = (a, b) => Math.round((parseLocal(b) - parseLocal(a)) / 86400000);
const isStrength = (a) => (a?.sport ? a.sport === "strength" || a.sport === "crossfit" : /strength|weight|styrke|crossfit/i.test(a?.type || ""));

/* lastTrained({ acts, lifts, focusByDay, today }) → { legs, upper, back }: days since each, null when never in 28 days.
   From the exercises of a session, the strength log, and – for a session from the watch, which has no exercises – the
   focus the plan has on that weekday (focusByDay: { 1: "back", 2: "legs" }). */
export function lastTrained({ acts = {}, lifts = {}, focusByDay = {}, today }) {
  const out = { legs: null, upper: null, back: null };
  const hit = (g, day) => { const d = daysBetween(day, today); for (const k of g === "full" ? ["legs", "upper", "back"] : [g]) if (k in out && d >= 0 && d <= 28 && (out[k] == null || d < out[k])) out[k] = d; };
  for (const [name, rows] of Object.entries(lifts || {})) { const g = groupOfExercise(name); if (g) for (const [day] of rows) hit(g, day); }
  for (const a of Object.values(acts)) {
    if (!isStrength(a) || !a.day) continue;
    const named = (a.sets || []).map((e) => groupOfExercise(e.id || e.n)).filter(Boolean);
    if (named.length) named.forEach((g) => hit(g, a.day)); else { const g = focusByDay[(parseLocal(a.day).getDay() + 6) % 7]; if (g) hit(g, a.day); }
  }
  return out;
}

/* frame(input) → { level, blockLegs, since, week, focus, allowStep, sets, reps, rest, why[] }
   level: "rest" (ill, race day, race week, Dagsform under 30) · "light" (Dagsform under 50, or back from illness) · "hold" (50–74) · "normal".
   raceWeek: the plan has no strength then. eventIn: days to the next race or event.
   day: { yesterday, today, tomorrow } each { km, long, hard, event, race } from the plan.
   why: [{ k, … }] the reasons, in the order they matter; the screen has a sentence for each. */
export function frame({ dagsform = null, sick = null, day = {}, acts = {}, lifts = {}, focusByDay = {}, today, phase = "Opbygning", deload = false, heavy = false, body = "keep", planned = null, weekPlan = 0, raceWeek = false, eventIn = null } = {}) {
  const load = dagsform?.parts?.find((x) => x.k === "load")?.acwr || 0;
  const why = [];
  const level = sick?.phase === "sick" || day.today?.race || day.today?.event || raceWeek || dagsform?.score < REST_UNDER ? "rest" : sick?.phase === "return" || dagsform?.level === "low" ? "light" : dagsform?.level === "ok" || load > 1.5 ? "hold" : "normal";
  if (sick?.phase === "sick") why.push({ k: "sick" }); else if (day.today?.race || day.today?.event) why.push({ k: "event" }); else if (raceWeek) why.push({ k: "raceweek" }); else if (dagsform?.score < REST_UNDER) why.push({ k: "form-rest", score: dagsform.score }); else if (sick?.phase === "return") why.push({ k: "return" });
  if (dagsform && level !== "rest") why.push(dagsform.level === "good" && level === "hold" ? { k: "load", acwr: load } : { k: `form-${dagsform.level}`, score: dagsform.score });
  if (!dagsform && level === "normal") why.push({ k: "noform" });
  const since = lastTrained({ acts, lifts, focusByDay, today });
  const big = (d) => !!d && (d.race || d.event || d.long || d.hard);
  const kind = (d) => (d.race || d.event ? "event" : d.long ? "long" : "hard");
  const blockLegs = big(day.tomorrow) ? { when: "tomorrow", what: kind(day.tomorrow) } : eventIn > 0 && eventIn <= EVENT_NEAR ? { when: "near", what: "event", n: eventIn } : big(day.today) ? { when: "today", what: kind(day.today) } : day.yesterday && (day.yesterday.long || day.yesterday.event) ? { when: "yesterday", what: kind(day.yesterday) } : since.legs != null && since.legs < 2 ? { when: "sore", what: "legs", n: since.legs } : null;
  const monday = ymd(addDays(parseLocal(today), -((parseLocal(today).getDay() + 6) % 7)));
  const strengthDays = new Set(Object.values(acts).filter((a) => isStrength(a) && a.day >= monday && a.day <= today).map((a) => a.day));
  const week = { done: strengthDays.size, plan: weekPlan }; const doneToday = strengthDays.has(today);
  let focus;
  if (level === "rest" || level === "light") focus = "light";
  else if (planned) focus = "plan";
  else {
    const open = GROUP3.map(([g]) => g).filter((g) => !(g === "legs" && blockLegs));
    if (open.every((g) => since[g] == null)) focus = blockLegs ? "back" : "full";
    else focus = [...open].sort((a, b) => (since[b] ?? 99) - (since[a] ?? 99))[0];
  }
  if (level !== "rest" && focus !== "plan") {
    if (blockLegs && level !== "light") why.push({ k: "legs", ...blockLegs });
    if (focus in since) why.push({ k: "due", g: focus, n: since[focus] });
    if (week.plan > 0 && week.done >= week.plan) why.push({ k: "extra", n: week.done });
  }
  const dose = doseFor({ phase, heavy, body, deload });
  const sets = level === "light" ? 2 : level === "hold" ? Math.max(2, dose.sets - 1) : Math.max(2, dose.sets);
  return { level, blockLegs, since, week, doneToday, focus, allowStep: level === "normal" && !deload, sets, reps: dose.reps, rest: level === "light" ? 45 : dose.rest, why };
}

// The weight for an exercise: a step up when the log says so and the day allows it, else last time's.
export function kiloFor(lifts, id, alias, today, allowStep) {
  if (BODYWEIGHT.has(patternOf(id))) return null;
  const li = liftInfo(foldAlias(lifts || {}, id, alias), id, today);
  return (allowStep && li.next) || li.last?.[1] || null;
}
const repsOf = (pattern, reps) => (pattern === "core" ? "8" : pattern === "carry" ? "40" : pattern === "hip" ? "20" : pattern === "hop" ? "20" : pattern === "calf" ? "12" : pattern === "back" ? "10" : String(reps));
// The unit the reps are counted in, for the text beside them.
export const unitOf = (pattern) => (pattern === "carry" ? "m" : pattern === "hip" || pattern === "hop" ? "s" : "");
const row = (v, pattern, f, lifts, today) => ({ id: v.id, n: v.name, how: v.how, pattern, sets: f.sets, reps: repsOf(pattern, f.reps), kg: kiloFor(lifts, v.id, v.name, today, f.allowStep) });

/* build({ frame, focus, length, gear, week, lifts, today }) → [{ id, n, how, pattern, sets, reps, kg }] */
export function build({ frame: f, focus, length = "normal", gear = "home", week = 0, lifts = {}, today }) {
  const n = LENGTHS.find(([k]) => k === length)?.[2] || 4; const out = [];
  for (const pattern of RECIPE[focus] || RECIPE.full) {
    if (out.length >= n) break;
    const v = variantsOf(pattern, focus === "light" ? "none" : gear, week).find((x) => !out.some((o) => o.id === x.id)); if (v) out.push(row(v, pattern, f, lifts, today));
  }
  return out;
}
// Another exercise for the same movement; the same one back when the list has only one.
export function swap(list, i, { frame: f, gear, light, lifts, today }) {
  const e = list[i]; const all = variantsOf(e.pattern, light ? "none" : gear, 0); const at = all.findIndex((x) => x.id === e.id);
  for (let k = 1; k <= all.length; k++) { const v = all[(at + k + all.length) % all.length]; if (!list.some((o) => o.id === v.id)) return list.map((o, j) => (j === i ? row(v, e.pattern, f, lifts, today) : o)); }
  return list;
}
export const canSwap = (list, i, gear, light) => variantsOf(list[i].pattern, light ? "none" : gear, 0).some((v) => !list.some((o) => o.id === v.id));
// Minutes for a session: 5 to warm up, 40 s of work per set and the rest between.
export const minutesOf = (list, rest) => (list.length ? 5 + Math.round(list.reduce((s, e) => s + e.sets, 0) * (40 + rest) / 60) : 0);

/* The names the AI may choose from: the library for the runner's equipment and body weight, and what the runner has
   lifted before. Leg work is left out on a guarded day, everything but core and back on a light one. */
export function library({ frame: f, gear, lifts = {}, today }) {
  const seen = new Map(); const add = (id, name, pattern, how) => { if (pattern && !seen.has(id) && !(f.blockLegs && LEGS.has(pattern)) && !(f.level === "light" && !["core", "back"].includes(pattern))) seen.set(id, { id, n: name, how, pattern, kg: kiloFor(lifts, id, name, today, f.allowStep) }); };
  for (const pattern of Object.keys(GROUP)) for (const g of f.level === "light" ? ["none"] : [gear, "none"]) for (const v of variantsOf(pattern, g, 0)) add(v.id, v.name, pattern, v.how);
  for (const id of Object.keys(lifts || {})) add(id, id, patternOf(id), "");
  return [...seen.values()];
}

/* fitWorkout(answer, { frame, gear, lifts, today }) → { rest: true, why } | { list, focus, why, changed } | null.
   The model's answer inside the frame: unknown exercises go, sets are cut to the frame's, a weight above what the log
   allows is cut to it, and a weight without any history is left blank. null when fewer than two exercises are left. */
export function fitWorkout(answer, { frame: f, gear, lifts = {}, today }) {
  if (!answer || typeof answer !== "object") return null;
  const why = String(answer.why || "").trim().slice(0, 500);
  if (answer.type === "rest") return { rest: true, why };
  const lib = new Map(library({ frame: f, gear, lifts, today }).flatMap((e) => [[e.id.toLowerCase(), e], [e.n.toLowerCase(), e]]));
  const list = []; let changed = false;
  for (const x of Array.isArray(answer.exercises) ? answer.exercises : []) {
    const e = lib.get(String(x?.name || "").trim().toLowerCase()); if (!e || list.some((o) => o.id === e.id)) { changed = true; continue; }
    if (list.length >= 7) { changed = true; break; }
    const sets = Math.min(f.sets + (e.kg == null ? 1 : 0), Math.max(1, Math.round(+x.sets) || f.sets)); if (+x.sets > sets) changed = true;
    const reps = Math.min(60, Math.max(1, Math.round(+x.reps) || parseInt(repsOf(e.pattern, f.reps), 10)));
    const want = +x.kg > 0 ? Math.round(+x.kg * 2) / 2 : null; const kg = e.kg == null ? null : Math.min(want ?? e.kg, e.kg); if (want != null && want !== kg) changed = true;
    list.push({ id: e.id, n: e.n, how: e.how, pattern: e.pattern, sets, reps: String(reps), kg });
  }
  if (list.length < 2) return null;
  const groups = [...new Set(list.map((e) => GROUP[e.pattern]))];
  return { list, focus: f.level === "light" ? "light" : groups.length === 3 || (groups.length === 2 && groups.includes("legs") && groups.includes("upper")) ? "full" : [...groups].sort((a, b) => list.filter((e) => GROUP[e.pattern] === b).length - list.filter((e) => GROUP[e.pattern] === a).length)[0], why, changed };
}
