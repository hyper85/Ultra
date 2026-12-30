import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { actLabel, ymd, parseLocal, addDays, mondayOf, parseFile, weeklyTotals, weekEffort, kind, mergeActivities, dedupeStore, manualActivity, isWellnessCSV, isReportCSV, wellnessFromCSV, mergeWellnessDays, restingHRSeries, daysToWellnessCSV, wellnessIntoLog, readExcel, decodeText, activitiesFromCSV, XTYPES, xLabel, activityFromStrava, withIncline } from "./import.js";
import { emptyPending, hasPending, changedKeys, changedLogFields, addPending, mergeSync } from "./merge.js";
import { supabase, syncEnabled, sendLoginLink, signOut, pullRemote, pullRemoteMeta, pushRemote, verifyCode, inviteFriend, stravaConnectURL, stravaExchange, stravaStatus, stravaSync, stravaDisconnect, STRAVA_STATE_KEY, garminStatus, garminConnect, garminSync, garminDisconnect, deleteMyAccount } from "./sync.js";
import { MODES, INJURY, AREAS, DIETS, INTOL } from "./options.js";
// Loaded when first shown: the questionnaire (first run), race day and the stats page are not part of the start-up bundle.
import ErrorBoundary from "./ErrorBoundary.jsx";
import { cleanActs, cleanLog, cleanProfile } from "./sanitize.js";
const Onboarding = lazy(() => import("./Onboarding.jsx"));
const RaceDay = lazy(() => import("./RaceDay.jsx"));
const Dashboard = lazy(() => import("./Dashboard.jsx"));
const loadTrain = () => import("./Train.jsx");
const Train = lazy(loadTrain);
import Icon from "./icons.jsx";
import { cleanSession, weeklyMinutes } from "./workouts.js";
import FloorsEdit, { floorsText } from "./Floors.jsx";
import { climbSince, floorsSince, isStairs, stairClimb, MAX_FLOORS, withFloors } from "./floors.js";
import { cleanTimer } from "./roundtimer.js";
import { frame, groupOfExercise } from "./suggest.js";
import { headOf } from "./suggesttext.js";
import Rings from "./Rings.jsx";
import { formAdvice, formLine, formWhy } from "./formtext.js";
import { GROUPS } from "./sports.js";
import { BODY, GEAR, buildStrength, DAILY_ANKLE, gearLabel, pickLiftDays } from "./strength.js";
import { bmrOf, dayTargets, dayTypeOf, mealIdeas } from "./nutrition.js";
import { StrengthSession, NutritionCard, fmtKg } from "./Strength.jsx";
import { addLift, foldAlias, liftInfo } from "./lifts.js";
import { addRemoved, dropRemoved } from "./removed.js";
import { timeoutSignal } from "./net.js";
import { readinessFor } from "./readiness.js";
import { progressionCap, scaleWeek } from "./progression.js";
import { sickState, applySick } from "./sick.js";
import { parseQuick, speechCtor } from "./quicklog.js";
import { quoteFor } from "./quotes.js";
import { fitnessReport } from "./fitness.js";
const actKind = kind; // the today screen shadows `kind` with the day's label
import { activeCoachPlan, eventsInWeek, coachPlanFromFile, normalizeCoachPlan, coachLabelDa } from "./coachplan.js";
import { buildInsights, coachContext, hrPeak, restingBaseline } from "./insights.js";
import { hrAt, karvonen } from "./hr.js";
import { describeSession, describeLong, describeEasy, sessionName, longRunPlan, sessionSteps, easyPaceFor } from "./sessions.js";
import { askCoach, proposePlan, proposeWorkout, loadChat, saveChat, SUGGESTED } from "./coach.js";
import { t, tn, locale, getLang } from "./i18n.js";
import LangSwitch from "./LangSwitch.jsx";
import { hillBenefit, fuelling } from "./race.js";
import { logToCSV, actsToCSV, downloadText } from "./export.js";

/* ================= storage (swappable) ================= */
const store = {
  async get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } },
  async set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
};

/* ================= helpers ================= */
// Danish day names; App() builds the translated copy (DAYS) from these at render time.
// The session types a day can be logged as, with what each asks for (Danish keys for t()).
const LOG_TYPES = [["Run", "Løb", "km · tid · RPE"], ["Walk", "Gang", "km · tid"], ["Strength", "Styrke", "tid · RPE"], ["HIIT", "HIIT", "tid · RPE"], ["Ride", "Cykling", "tid · RPE"], ["Workout", "Andet", "tid · RPE"]];
const DAYS_DA = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"];
const PH = {
  Genopbygning: "var(--blue)",
  Opbygning: "var(--green)",
  "Ultra-prep": "var(--orange)",
  Løbsspecifik: "var(--orange)",
  Nedtrapning: "var(--violet)",
};
const thisMonday = () => mondayOf(new Date());
const fmtPaceMin = (m) => { const mm = Math.floor(m); const ss = Math.round((m - mm) * 60); return ss === 60 ? `${mm + 1}:00` : `${mm}:${String(ss).padStart(2, "0")}`; };
const fmtHours = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
// Quick RPE on the today card: five taps cover the scale; the day form still takes any value 1–10.
const LOG_FIELD = { km: "Løbet km", rpe: "RPE", hr: "Hvilepuls", wt: "Vægt", sleep: "Søvn t" }; // aria-labels for the log cells
const QUICK_RPE = [[2, "Let"], [4, "Rolig"], [6, "Jævn"], [8, "Hård"], [10, "Max"]];
const fmt = (d) => d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
// "12.–18. okt." when the week sits in one month, else "28. sep.–4. okt."
// ACWR and other two-decimal ratios in the reader's language: 1,68 in Danish, 1.68 in English (toFixed always gave a dot).
export const dec2 = (v) => Number(v).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtRange = (a, b) => (a.getMonth() === b.getMonth() ? `${a.toLocaleDateString(locale(), { day: "numeric" })}–${fmt(b)}` : `${fmt(a)}–${fmt(b)}`);
const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 86400000 + 1) / 7);
};

/* ================= everyday life ================= */
// How much time a day realistically offers. Drives which days get sessions and how big they may be.
export const AVAIL = [["none", "Ingen tid"], ["short", "Kort"], ["normal", "Normal"], ["long", "Lang"]];
const AV = { none: 0, short: 1, normal: 2, long: 3 };
export const TIMES = [["", "Når det passer"], ["morning", "Morgen"], ["noon", "Middag"], ["evening", "Aften"]];
const TIME_ICON = { morning: "☀", noon: "◐", evening: "☾" };
export const LEVELS = [[1, "Begynder – løber under 1 år"], [2, "Motionist – løber jævnt"], [3, "Erfaren – har løbet maraton/ultra"], [4, "Konkurrence – høj volumen i årevis"]];
const PEAK_MULT = { 1: 2.0, 2: 2.6, 3: 3.0, 4: 3.3 };
const LONG_FRAC = { 1: 0.4, 2: 0.5, 3: 0.55, 4: 0.6 };
export const FAMILY = [["single", "Single"], ["partner", "Par uden børn"], ["kids", "Børn hjemme"]];
const day = (avail, time = "", note = "") => ({ avail, time, note });
export const defaultSched = () => [day("normal", "morning"), day("none"), day("normal"), day("normal"), day("none"), day("long"), day("normal")];
// Build a schedule from the old Mon–Fri run-day toggles so existing profiles keep their plan.
const schedFromLegacy = (runDays = [0, 2, 3], longDay = 5) => [0, 1, 2, 3, 4, 5, 6].map((d) => d === longDay ? day("long") : d >= 5 ? day("normal") : day(runDays.includes(d) ? "normal" : "none"));
const schedFor = (p, wkStart) => {
  // An empty or short week (a profile edited by hand, an old version) falls back to the default week, not to 7 rest days.
  const A = p.sched?.A?.length === 7 ? p.sched.A : defaultSched();
  if (!p.altWeeks || p.sched?.B?.length !== 7) return { sched: A, label: "" };
  const diff = Math.round((wkStart - parseLocal(p.altStart || p.startDate)) / 86400000 / 7);
  const isA = ((diff % 2) + 2) % 2 === 0;
  return { sched: isA ? A : p.sched.B, label: isA ? "A" : "B" };
};

/* ================= coach plan (trænerplan) =================
   The real plan from the coach, week by week, used as-is. Principle 1: its numbers are a ceiling, not a floor.
   Principle 3: the days are fixed (run Mon/Wed/Thu/Sat, legs Mon evening after the run, upper body Tue, long Sat, back-to-back Sun). */
const PHASE_DA = { Rebuild: "Genopbygning", Build: "Opbygning", "Ultra Prep": "Ultra-prep", Taper: "Nedtrapning" };
export function buildCoachPlan(p) {
  const sched = p.sched?.A || defaultSched();
  const CP = activeCoachPlan(p);
  const W = CP.week;
  // An event (race, march) replaces the plan's day; a walk carries no run km. The week after an event over 6 hours
  // becomes a recovery week: 60 % of the planned km (days under 3 km dropped), no hard session, no back-to-back –
  // unless the coach already planned it as an easy week, then it is only labelled.
  let recoverFrom = null;
  const rows = CP.weeks.map((w) => {
    const days = [...w.days];
    const ev = eventsInWeek(CP.events.filter((e) => !e.main), w.start);
    for (const [i, e] of Object.entries(ev)) days[i] = e.kind === "walk" ? 0 : e.km || days[i];
    let session = w.session, focus = w.focus, deload = !!w.deload, recovery = null;
    if (recoverFrom) {
      recovery = { after: recoverFrom.name, hours: recoverFrom.hours, planned: w.km };
      if (!w.deload && !w.recovery) {
        // 60 % of the planned week (back-to-back included), the back-to-back run goes, days under 3 km go, and what
        // they leave is spread over the remaining days pro rata – not all on the long run.
        const target = Math.round(days.reduce((a, b, i) => a + (ev[i] ? 0 : b), 0) * 0.6);
        if (!ev[W.b2bDay] && !w.race) days[W.b2bDay] = 0;
        for (let i = 0; i < 7; i++) { if (ev[i]) continue; const v = Math.round(days[i] * 0.6); days[i] = v >= 3 ? v : 0; }
        const free = [0, 1, 2, 3, 4, 5, 6].filter((i) => !ev[i] && days[i] > 0).sort((a, b) => days[b] - days[a]);
        const sum = free.reduce((a, i) => a + days[i], 0);
        if (sum > 0) { const k = target / sum; for (const i of free) days[i] = Math.round(days[i] * k); days[free[0]] += target - free.reduce((a, i) => a + days[i], 0); }
      } else if (!ev[W.b2bDay] && !w.race && !w.deload) days[W.b2bDay] = 0; // a week the coach planned as easy is only labelled
      session = "Kun roligt"; deload = true;
    }
    recoverFrom = Object.values(ev).find((e) => (e.hours || 0) > 6) || null;
    const hasEv = Object.keys(ev).length > 0;
    const km = hasEv || recovery ? days.reduce((a, b) => a + b, 0) : w.km;
    const runDays = days.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
    const qDay = /kun roligt/i.test(session) || w.race || ev[W.qualityDay] ? null : W.qualityDay;
    return { i: w.n, wkStart: parseLocal(w.start), key: w.start, iso: w.iso, phase: PHASE_DA[w.phase] || w.phase, km, target: km, unplaced: 0,
      lng: ev[W.longDay] ? 0 : days[W.longDay], sun: ev[W.b2bDay] || ev[W.longDay] ? 0 : days[W.b2bDay] /* the day after an event is an easy run, not a back-to-back */, deload, isRace: !!w.race, quality: session, focus, days, longDay: W.longDay, qDay, runDays, sched, schedLabel: "", coach: true,
      events: ev, recovery };
  });
  return { rows, weeks: rows.length, peak: Math.max(...rows.filter((r) => !r.isRace).map((r) => r.km)), restart: rows[0].km, coach: true, cp: CP };
}

/* ================= plan engine ================= */
/* The training mode: "race" (default), "hybrid" (strength and running weighted equally), "strength" (strength only,
   no running plan) or "fitness" (running for fitness, no race). Profiles from before modes: style "hybrid" → hybrid. */

export const modeOf = (p = {}) => (MODES.some(([k]) => k === p.mode) ? p.mode : p.style === "hybrid" ? "hybrid" : "race");
export function buildPlan(p, { easyPaceMinKm } = {}) {
  const level = p.level || 2;
  const paceE = easyPaceMinKm > 0 ? easyPaceMinKm : easyPaceFor(level);
  let start = parseLocal(p.startDate || PLAN_START);
  /* Training mode (modeOf): "race" builds toward a race; "hybrid" does too when it has a race date; "fitness",
     "strength" and a race-free hybrid get a rolling plan – 4-week blocks (3 up, 1 easy) that ramp to a top and hold
     it, with no taper and no race week, and keep going as the weeks pass. "strength" has no running in it at all. */
  const mode = modeOf(p);
  const raceD = p.raceDate ? parseLocal(p.raceDate) : null;
  const realRace = !!(raceD && !isNaN(raceD) && raceD > start);
  const rolling = mode === "fitness" || mode === "strength" || (mode === "hybrid" && !realRace);
  const strengthOnly = mode === "strength";
  // A race profile without a race yet (the questionnaire is not done): plan 16 weeks for 50 km, so nothing divides by NaN.
  const race = realRace ? raceD : addDays(start, 16 * 7);
  let weeks = Math.floor(Math.round((race - start) / 86400000) / 7) + 1;
  // Under 8 weeks to the race: the plan is still 8 weeks, but it ENDS on the race – it starts earlier, so the runner
  // joins it part of the way in. Stretching it instead put the taper and the race week after the real race.
  if (!rolling && weeks < 8) { if (realRace) start = addDays(mondayOf(race), -7 * 7); weeks = 8; }
  if (rolling) { const since = Math.max(0, Math.round((mondayOf(new Date()) - start) / 86400000 / 7)); weeks = Math.max(16, since + 12); }
  const raceKm = rolling ? 0 : +p.raceKm > 0 ? +p.raceKm : 50;
  const ultraRace = raceKm >= 42; // back-to-back weekends and the ultra rules only for marathon and longer
  const injured = p.injury === "injured", sore = p.injury === "sore";
  // Never below a small floor: a runner who types 0 km still needs a plan that starts somewhere.
  const restart = p.breakWeeks >= 2 || injured ? Math.max(20, Math.round(+p.currentKm * 0.65)) : Math.max(level === 1 ? 12 : 15, Math.round(+p.currentKm * 1.1));
  // Peak volume: enough for the race, never below what the runner already handles, scaled by the chosen model and by injury status.
  const peakTarget = Math.round(Math.max(45, raceKm * 0.95, restart * 1.2) * (injured ? 0.9 : sore ? 0.95 : 1));
  // The model's scale (Minimum 0.8 / Balanceret 1.0 / Volumen 1.15) applies to the final top, after the experience cap,
  // so the three models always differ. Never below a small step above the restart volume, never above 120 km.
  // Hybrid (opt-in): the strength sessions are a goal of their own, so the running top is 15 % lower to leave room
  // for recovery. The ultra style (the default) is untouched.
  const styleScale = mode === "hybrid" ? 0.85 : 1;
  // Without a race the top is a sustainable step above today's volume (×1.5, at most +30 km), not a race's demand.
  const rollTop = Math.min(restart * 1.5, restart + 30);
  const peak = Math.min(120, Math.max(Math.round(restart * 1.1), Math.round((rolling ? rollTop : Math.min(peakTarget, restart * PEAK_MULT[level])) * (p.peakScale || 1) * styleScale)));
  // The long run: an ultra's share of the race (≤ 50 km); a marathon's ~32 km; a shorter race longer than the race
  // itself (a 10 km runner's long run is not 5 km); no race: a steady weekly long run by level.
  const longCap = rolling ? [0, 16, 20, 24, 28][level] : raceKm >= 50 ? Math.min(Math.round(raceKm * LONG_FRAC[level]), 50) : raceKm >= 42 ? Math.min(32, Math.round(raceKm * 0.75)) : Math.min(32, Math.max(Math.round(raceKm * 1.3), 10 + 2 * level));
  const taper = rolling ? 0 : raceKm >= 42 ? 3 : raceKm >= 21 ? 2 : 1;
  const TAPER = { 3: [0.65, 0.45, 0.3], 2: [0.6, 0.35], 1: [0.5] }[taper] || [];
  const rebuild = p.breakWeeks >= 2 || injured ? 4 : 0;
  const ramp = weeks - taper - rebuild;
  const ultra = Math.round(ramp * 0.45);
  const build = ramp - ultra;
  const rows = [];
  let km = restart;
  for (let i = 1; i <= weeks; i++) {
    const wkStart = addDays(start, (i - 1) * 7);
    const isRace = !rolling && i === weeks;
    let phase, deload = false, quality, focus;
    if (rolling && i > rebuild) {
      // 4-week blocks: three up, one easy; the volume climbs to the top over ~12 weeks and holds it after that
      const j = i - rebuild; const pos = ((j - 1) % 4) + 1;
      phase = "Opbygning";
      const b0 = Math.min(rebuild ? restart * 1.35 : restart, peak);
      km = Math.round(b0 + (peak - b0) * Math.min(1, (j - 1) / 12));
      if (pos === 4) { deload = true; km = Math.round(km * 0.72); }
      quality = strengthOnly ? null : sore && j <= 3 ? ["Rolig tempo 12 min", "Rolig tempo 15 min", "Stigninger 6×20 s"][j - 1] : ["8×2 min tærskel", "20 min tempo", "Bakker 6×90 s", "5×3 min tærskel", "25 min tempo"][j % 5];
      focus = strengthOnly ? (deload ? "Let uge: et sæt mindre, teknik før kilo." : "Styrke er målet. Løb og cardio kan logges som ekstra.") : deload ? "Let uge. Lad formen sætte sig." : j > 12 ? "Hold formen: samme volumen, variation i de hårde pas." : "Byg formen roligt op. Det meste i snakketempo.";
      if (strengthOnly) km = 0;
    } else if (i <= rebuild) {
      phase = "Genopbygning";
      km = Math.round(restart + restart * 0.35 * ((i - 1) / Math.max(1, rebuild - 1)));
      if (i === rebuild) { deload = true; km = Math.round(km * 0.72); }
      quality = injured ? ["Gå/løb 8×(3 min løb / 1 min gang)", "Gå/løb 6×(5 min løb / 1 min gang)", "Rolig 30 min + stigninger 4×15 s", "Rolig 40 min, kun hvis smertefri"][i - 1]
        : i === 1 ? "Kun roligt" : i === 2 ? "Stigninger 4×20 s" : "6×2 min tærskel";
      focus = injured ? t("Skadesfase{area}: stop ved smerte, der ændrer skridtet. Fod- og hoftestyrke 3×/uge.", { area: p.injuryArea ? ` (${t(p.injuryArea).toLowerCase()})` : "" })
        : i === 1 ? "Returuge. Alt roligt, blødt underlag, ankelarbejde dagligt." : "Rolig genopbygning. Ingen smerte, der ændrer skridtet.";
    } else if (i <= rebuild + build) {
      phase = "Opbygning";
      const j = i - rebuild;
      // Build phase: from a step above current volume (but not above 85 % of peak) up to 65 % of peak.
      // Week 1 of the build sits at the restart volume (after a rebuild block: a step above it), never a 35 % jump.
      const b0 = Math.min(rebuild ? restart * 1.35 : restart, peak * 0.85), b1 = Math.max(peak * 0.65, b0);
      km = Math.round(b0 + (b1 - b0) * ((j - 1) / Math.max(1, build - 1)));
      if (j % 4 === 0 && j !== build) { deload = true; km = Math.round(km * 0.72); }
      quality = sore && j <= 3 ? ["Rolig tempo 12 min", "Rolig tempo 15 min", "Stigninger 6×20 s"][j - 1] : ["8×2 min tærskel", "20 min tempo", "Bakker 6×90 s", "5×3 min tærskel", "25 min tempo"][j % 5];
      focus = sore && j <= 3 ? "Øm: RPE under 6, ingen bakker. Bliver det værre, skift til 'Skadet' under Indstillinger." : deload ? "Nedtrapningsuge. Lad tilpasningen sætte sig." : "Stak aerob volumen. Lang tur på trail med 40–60 g kulhydrat/t.";
    } else if (i <= weeks - taper) {
      phase = "Ultra-prep"; // shown as "Løbsspecifik" for races under 42 km (phaseLabel below)
      const j = i - rebuild - build;
      km = Math.round(peak * 0.7 + peak * 0.3 * Math.min(1, (j - 1) / Math.max(1, ultra - 1))); // week 1 at 0.7 × peak: no jump from the build's 0.65
      if (j % 3 === 0 && j !== ultra) { deload = true; km = Math.round(km * 0.68); }
      quality = ["Bakker 8×90 s", "2×15 min tempo", "Løbstempo 2×15 min", "3×10 min tærskel", "2×20 min tempo"][j % 5];
      focus = deload ? (ultraRace ? "Nedtrapningsuge før de store weekender." : "Let uge. Lad formen sætte sig.") : ultraRace ? "Back-to-back weekend. Kit- og lygtetest. 60–90 g kulhydrat/t." : "Løbsspecifik fart. Den lange tur i roligt tempo.";
    } else {
      phase = "Nedtrapning";
      const j = i - (weeks - taper);
      km = Math.round(peak * TAPER[j - 1]); deload = true;
      quality = ["2×12 min tempo", "Løbstempo 2×10 min", "Åbnere 3×1 min"].slice(3 - taper)[j - 1];
      focus = isRace ? "Løbsuge. Start absurd roligt, gå hver stigning, spis fra minut 30." : "Volumen ned, friskhed op. Logistik og kit på plads.";
    }
    let lng = Math.min(longCap, Math.round(km * (phase === "Ultra-prep" ? 0.5 : 0.42)));
    if (isRace) lng = raceKm;
    if (phase === "Genopbygning") lng = Math.min(lng, injured ? 5 + 3 * i : i === 1 ? 12 : lng);
    let sun = phase === "Ultra-prep" && !deload && ultraRace ? Math.round(lng * 0.45) : 0;
    if (phase === "Nedtrapning" && i === weeks - taper + 1 && ultraRace) sun = Math.round(lng * 0.4);
    // ---- fit the week into the days everyday life actually offers
    const { sched, label: schedLabel } = schedFor(p, wkStart);
    const avail = sched.map((d) => AV[d.avail] ?? 0);
    const order = [5, 6, 0, 1, 2, 3, 4]; // weekend first when we have to pick
    let longDay = avail[p.longDay] >= 3 ? p.longDay : order.find((d) => avail[d] >= 3);
    if (longDay == null) { longDay = order.find((d) => avail[d] >= 2); if (longDay != null && !isRace) lng = Math.min(lng, 16); } // no long slot: long run is capped
    if (longDay == null) { longDay = order.find((d) => avail[d] >= 1); if (longDay != null && !isRace) lng = Math.min(lng, 8); }
    if (isRace && realRace) longDay = (race.getDay() + 6) % 7; // race week: the race is on the race's own weekday, not the usual long-run day
    const b2bDay = longDay == null ? null : (longDay + 1) % 7;
    if (b2bDay == null || avail[b2bDay] < 2) sun = 0;
    const maxRun = Math.min(7, Math.max(2, (p.maxRunDays || 4) - (injured ? 1 : 0)));
    const slots = Math.max(0, maxRun - (longDay == null ? 0 : 1)); // the back-to-back run in ultra-prep comes on top
    const cands = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== longDay && !(sun && d === b2bDay) && avail[d] >= 1)
      .sort((a, b) => (b === p.qualityDay) - (a === p.qualityDay) || avail[b] - avail[a] || a - b);
    const runDays = cands.slice(0, slots).sort((a, b) => a - b);
    const qDay = runDays.includes(p.qualityDay) && avail[p.qualityDay] >= 2 ? p.qualityDay : runDays.find((d) => avail[d] >= 2) ?? null;
    const pool = Math.max(0, km - (longDay == null ? 0 : lng) - sun);
    const days = [0, 0, 0, 0, 0, 0, 0];
    const cap = (d) => (avail[d] === 1 ? Math.min(8, Math.max(4, Math.round(km * 0.15))) : Infinity);
    let left = pool, open = [...runDays];
    for (let pass = 0; pass < 3 && left > 0 && open.length; pass++) {
      const w = open.map((d) => (d === qDay ? 1.15 : avail[d] === 1 ? 0.6 : 1));
      const tot = w.reduce((a, b) => a + b, 0);
      const give = open.map((d, k) => Math.min(cap(d) - days[d], Math.round((left * w[k]) / tot)));
      open.forEach((d, k) => (days[d] += give[k]));
      left = pool - runDays.reduce((a, d) => a + days[d], 0);
      open = open.filter((d) => days[d] < cap(d));
    }
    if (longDay != null) days[longDay] = lng;
    if (sun && b2bDay != null) days[b2bDay] = sun;
    // The hard day's km is its steps (warm-up + work + recoveries + cool-down, sessions.js), never a share of the
    // week: the card's text and its km are one list. What it gives or takes goes to the week's easy days.
    // Never over the week's target: a session that needs more than its share takes it from the easy days (down to 3 km);
    // if that is not enough, the hard day keeps what fits and its card fits the warm-up and cool-down to it (sessions.js).
    const steps = qDay != null && days[qDay] > 0 ? sessionSteps(quality, { easyPaceMinKm: paceE }) : null;
    if (steps) {
      const easyDays = runDays.filter((d) => d !== qDay && d !== longDay && d !== b2bDay && days[d] > 0);
      const have = days[qDay], want = steps.km;
      const r2 = (x) => Math.round(x * 2) / 2;
      if (want <= have) { // the session is shorter: what it frees goes to the easy days (never over their cap)
        days[qDay] = want;
        for (const d of easyDays) { const add = Math.min(r2((have - want) / easyDays.length), cap(d) - days[d]); if (add > 0) days[d] += add; }
      } else { // it needs more: taken from the easy days down to 3 km, and the hard day gets exactly what was taken
        const room = easyDays.reduce((a, d) => a + Math.max(0, days[d] - 3), 0);
        const take = Math.min(want - have, room);
        let taken = 0;
        for (const d of easyDays) { const sh = room ? Math.min(Math.max(0, days[d] - 3), r2((take * Math.max(0, days[d] - 3)) / room)) : 0; days[d] -= sh; taken += sh; }
        days[qDay] = have + taken;
      }
    }
    // Rounding in the distribution can land a little over the week's target: trim it from the easy days (largest first).
    if (!isRace) {
      let over = days.reduce((a, b) => a + b, 0) - km;
      const trim = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== longDay && d !== b2bDay && days[d] > 2).sort((a, b) => (a === qDay) - (b === qDay) || days[b] - days[a]);
      for (const d of trim) { if (over <= 0) break; const cut = Math.min(over, days[d] - 2); days[d] -= cut; over -= cut; } // easy days first, the hard day last
    }
    const total = days.reduce((a, b) => a + b, 0);
    const unplaced = Math.max(0, km - total);
    const phaseLabel = phase === "Ultra-prep" && !ultraRace ? "Løbsspecifik" : phase;
    rows.push({ i, wkStart, key: ymd(wkStart), iso: isoWeek(wkStart), phase, phaseLabel, km: total, target: km, unplaced, lng, sun, deload, isRace, quality, focus, days, longDay, qDay: strengthOnly ? null : qDay, runDays: strengthOnly ? [] : runDays, sched, schedLabel });
  }
  return { rows, weeks, peak, restart, rolling, mode };
}

/* ================= app ================= */
const PLAN_START = "2026-08-24"; // mandag i uge 35
const PROFILE_VERSION = 5;
const DEFAULT = {
  v: PROFILE_VERSION,
  // Blank for a new user: the questionnaire asks for everything. Nothing here belongs to any one runner.
  name: "", age: "", height: "", weight: "", restHR: "", maxHR: 0,
  currentKm: 0, breakWeeks: 0, startDate: PLAN_START, includeHikes: false,
  raceName: "", raceDate: "", raceKm: "", raceVert: "",
  qualityDay: 2, longDay: 5, liftDays: [1, 3],
  sex: "m", level: 2, maxRunDays: 4, family: "single", altWeeks: false, altStart: PLAN_START,
  goal: "finish", body: "keep", gear: "home", onboarded: false, injury: "none", injuryArea: "", injuryNote: "", diet: "all", intol: [], coachMode: false,
  sched: { A: defaultSched(), B: defaultSched() },
};

export default function App() {
  // Translated copies of the label arrays. Built here, not at module level, because the app remounts on a language change.
  const DAYS = DAYS_DA.map((x) => t(x));
  const AVAIL_T = AVAIL.map(([k, l]) => [k, t(l)]);
  const TIMES_T = TIMES.map(([k, l]) => [k, t(l)]);
  const LEVELS_T = LEVELS.map(([k, l]) => [k, t(l)]);
  const FAMILY_T = FAMILY.map(([k, l]) => [k, t(l)]);
  // Day name in running text: lower-case in Danish ("hård session ons"), as-is in English ("hard session Wed").
  const dayLow = (i) => (getLang() === "da" ? DAYS[i].toLowerCase() : DAYS[i]);
  const [p, setPRaw] = useState(DEFAULT);
  // Every user-driven change goes through setP/saveLog/saveActs, which stamp updatedAt for cloud sync.
  const metaRef = useRef({ updatedAt: 0 });
  const [dirty, setDirty] = useState(0);
  const touch = () => { metaRef.current = { updatedAt: Date.now() }; store.set("ultraplan-meta", metaRef.current); setDirty((x) => x + 1); };
  // What this device changed since it last saw the cloud (merge.js): profile fields, log week|field, activity ids.
  // A device that was left open for days then lays only its own changes on top of a newer cloud row.
  const pendingRef = useRef(emptyPending());
  const remoteAtRef = useRef(0); // the cloud row's updated_at as this device last saw it (pulled or pushed); 0 = unknown
  const markPending = (part, keys) => { if (!keys.length) return; pendingRef.current = addPending(pendingRef.current, part, keys); store.set("ultraplan-pending", pendingRef.current); };
  const setP = (v) => { touch(); setPRaw((prev) => { const next = typeof v === "function" ? v(prev) : v; markPending("profile", changedKeys(prev, next)); return next; }); };
  // Strength log: the day's weight for one exercise (lifts.js). Body-weight programmes (gear "none") have no kilo fields.
  const setLift = (id, kg, shown) => setP((prev) => ({ ...prev, lifts: addLift(foldAlias(prev.lifts, id, shown), id, ymd(new Date()), kg) }));
  const [log, setLog] = useState({});          // keyed by the Monday of the week ("YYYY-MM-DD")
  const [acts, setActs] = useState({});        // imported activities keyed by id
  const logRef = useRef(log); logRef.current = log; const actsRef = useRef(acts); actsRef.current = acts;
  const [importMsg, setImportMsg] = useState(null);
  const [importing, setImporting] = useState(false);
  const [view, setView] = useState(() => { try { return sessionStorage.getItem("ultraplan-view") || "today"; } catch { return "today"; } }); // kept per tab, so a language switch (which remounts the app) lands where you were
  useEffect(() => { try { sessionStorage.setItem("ultraplan-view", view); } catch { /* ignore */ } }, [view]);
  // The free session being logged (Træning): kept on the device, so it survives a reload, a phone lock and the gym's poor net.
  const [ses, setSesRaw] = useState(() => { try { const v = cleanSession(JSON.parse(localStorage.getItem("ultraplan-session") || "null")); if (!v?.timer) return v; const { timer, ...rest } = v; const ok = cleanTimer(timer, v, Date.now()); return ok ? { ...rest, timer: ok } : rest; } catch { return null; } });
  const setSes = (v) => { setSesRaw(v); try { if (v) localStorage.setItem("ultraplan-session", JSON.stringify(v)); else localStorage.removeItem("ultraplan-session"); } catch { /* private mode: only in memory */ } };
  useEffect(() => { const id = setTimeout(() => loadTrain().catch(() => {}), 3000); return () => clearTimeout(id); }, []); // so Træning opens without a connection
  const [openMore, setOpenMore] = useState(null); // which "Mere" section to open when arriving from another screen (strava | files | strength)
  // Arriving under Indstillinger with a section to open (Strava return, deep links): scroll that section to the top.
  useEffect(() => { if (view === "more" && openMore) requestAnimationFrame(() => document.getElementById(openMore)?.scrollIntoView({ block: "start" })); }, [view, openMore]);
  const [ready, setReady] = useState(false);
  const fileRef = useRef(null);

  const migrateProfile = (sp) => {
    const v = sp.v || 1;
    let migrated = sp;
    // v1 carried an auto-generated start date; move it to the fixed plan start.
    if (v < 2) migrated = { ...migrated, startDate: PLAN_START };
    // v2 had Mon–Fri run toggles; turn them into a 7-day availability schedule.
    if (v < 3) { const A = schedFromLegacy(migrated.runDays, migrated.longDay); const { runDays, ...rest } = migrated; migrated = { ...rest, sched: { A, B: A.map((d) => ({ ...d })) }, maxRunDays: Math.min(6, (runDays?.length ?? 3) + 1) }; }
    // v3 predates the questionnaire; a profile that already exists has been set up by hand, so don't force it.
    if (v < 4 && Object.keys(sp).length > 0) migrated = { ...migrated, onboarded: true };
    // v4 mixed the race goal and the body goal in one field; "lettere" becomes the body goal "lean".
    if (v < 5 && migrated.goal === "lean") migrated = { ...migrated, goal: "finish", body: "lean" };
    // A profile that has used the coach plan keeps the option to go back to it (the plan is offered to no one else).
    if (migrated.coachMode === true) migrated = { ...migrated, coachAvailable: true };
    return { ...DEFAULT, ...migrated, v: PROFILE_VERSION };
  };
  useEffect(() => { (async () => {
    const meta = await store.get("ultraplan-meta"); if (meta?.updatedAt) metaRef.current = meta;
    const pend = await store.get("ultraplan-pending"); if (pend && Array.isArray(pend.profile) && Array.isArray(pend.log) && Array.isArray(pend.acts)) pendingRef.current = pend;
    const seen = await store.get("ultraplan-remote-at"); if (+seen > 0) remoteAtRef.current = +seen;
    const sp = await store.get("ultraplan-profile");
    if (sp) setPRaw(migrateProfile(cleanProfile(sp)));
    const slRaw = await store.get("ultraplan-log");
    // Legacy logs keyed by week number are re-keyed below before cleaning (cleanLog keeps date keys only).
    const sl = slRaw && typeof slRaw === "object" && Object.keys(slRaw).some((k) => /^\d+$/.test(k)) ? slRaw : slRaw ? cleanLog(slRaw) : slRaw;
    if (sl) {
      // Logs saved before v2 were keyed by week number; re-key them by the week's Monday using the start date they were logged against.
      const legacy = Object.keys(sl).some((k) => /^\d+$/.test(k));
      if (legacy) {
        const start = parseLocal(sp?.startDate || PLAN_START);
        const n = {};
        for (const [k, v] of Object.entries(sl)) n[/^\d+$/.test(k) ? ymd(addDays(start, (+k - 1) * 7)) : k] = v;
        const cn = cleanLog(n); setLog(cn); store.set("ultraplan-log", cn);
      } else setLog(sl);
    }
    const sa = await store.get("ultraplan-activities"); if (sa) setActs(cleanActs(sa));
    setReady(true);
  })(); }, []);
  useEffect(() => { if (ready) store.set("ultraplan-profile", p); }, [p, ready]);
  // The refs follow every save at once (not only on the next render), so two syncs finishing close together (Strava and
  // Garmin on app start) each build on the other's result instead of an older copy of the log.
  const saveLog = (n) => { markPending("log", changedLogFields(logRef.current, n)); touch(); logRef.current = n; setLog(n); store.set("ultraplan-log", n); };
  // After "Slet historik" (p.historyFrom) nothing from before that day comes back: not from a Strava/Garmin sync that
  // looks a few days back, and not from a file. Every save goes through here, so the rule holds everywhere.
  const sinceHistory = (n) => { const from = pRef.current?.historyFrom; return from ? Object.fromEntries(Object.entries(n).filter(([, a]) => !(a?.day < from))) : n; };
  // What may be kept: nothing from before "Slet historik", and no imported session the runner has deleted (removed.js).
  const keepActs = (n) => dropRemoved(sinceHistory(n), pRef.current?.removed);
  const saveActs = (raw) => { const n = keepActs(raw); markPending("acts", changedKeys(actsRef.current, n)); touch(); actsRef.current = n; setActs(n); store.set("ultraplan-activities", n); };
  const pRef = useRef(p); pRef.current = p;

  /* ---- account & cloud sync (Supabase, optional) ---- */
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!syncEnabled); // without Supabase there is nothing to wait for
  const [email, setEmail] = useState("");
  const [authMsg, setAuthMsg] = useState(null);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => { if (cooldown <= 0) return; const tmr = setTimeout(() => setCooldown((c) => c - 1), 1000); return () => clearTimeout(tmr); }, [cooldown]);
  const [syncMsg, setSyncMsg] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMsg, setInviteMsg] = useState(null);
  const [inviting, setInviting] = useState(false);
  const invite = async (e) => {
    e.preventDefault();
    if (inviting || !inviteEmail.trim()) return;
    setInviting(true); setInviteMsg(null);
    try { await inviteFriend(inviteEmail.trim()); setInviteMsg({ text: t("Invitation sendt til {email}. Linket i mailen virker i 24 timer.", { email: inviteEmail.trim() }) }); setInviteEmail(""); }
    catch (err) { setInviteMsg({ warn: true, text: err.message }); }
    setInviting(false);
  };
  const pulledRef = useRef(false);
  const [pulled, setPulled] = useState(false);
  const prevUserRef = useRef(null); // the account this tab last synced for
  /* ---- Strava ---- */
  const [strava, setStrava] = useState({ connected: null, athlete: null, lastSync: null, busy: false, msg: null });
  const stravaRef = useRef({ synced: false, exchanging: false });
  const lastSyncAtRef = useRef(0); // when this tab last pulled from Strava
  const stravaBusyRef = useRef(false); stravaBusyRef.current = strava.busy;
  // Pull new activities from Strava and merge them like a file import (same dedupe, same weekly totals).
  const runStravaSync = async (silent = false) => {
    setStrava((x) => ({ ...x, busy: true, msg: silent ? x.msg : null }));
    try {
      const r = await stravaSync();
      lastSyncAtRef.current = Date.now();
      const parsed = (r.activities || []).map(activityFromStrava).filter(Boolean);
      const merged = mergeActivities(actsRef.current, parsed);
      const { next, removed } = dedupeStore(merged.next);
      const { added, replaced, enriched } = merged;
      if (added || replaced || removed || enriched) { saveActs(next); applyActivities(next, p.includeHikes); }
      const runs = parsed.filter((a) => a.kind === "run").length, others = parsed.length - runs;
      const swapped = replaced + removed;
      setStrava((x) => ({ ...x, connected: true, athlete: r.athlete || x.athlete, lastSync: r.lastSync, busy: false, msg: { text: added ? t("Hentede {added} nye fra Strava ({runs} løb{others}).", { added, runs, others: others ? t(", {n} andet", { n: others }) : "" }) + (swapped ? " " + t("{n} indtastede pas erstattet af urets udgave.", { n: swapped }) : "") : swapped ? t("Strava: ingen nye, men {n} indtastede pas erstattet af urets udgave.", { n: swapped }) : t("Strava: ingen nye aktiviteter.") } }));
    } catch (e) { setStrava((x) => ({ ...x, busy: false, connected: e.connected === false ? false : x.connected, msg: silent && e.status === 404 ? null : { warn: true, text: e.message } })); }
  };
  // A PWA that stays open is never "opened" again, so the once-per-load sync misses the session you just finished.
  // Coming back to the app (tab visible, window focused) re-syncs silently when the last sync is over 5 minutes old.
  const syncFnRef = useRef(null); syncFnRef.current = runStravaSync;
  useEffect(() => {
    if (!strava.connected) return;
    const onBack = () => {
      if (document.visibilityState !== "visible" || stravaBusyRef.current) return;
      if (Date.now() - lastSyncAtRef.current < 5 * 60000) return;
      syncFnRef.current?.(true);
    };
    document.addEventListener("visibilitychange", onBack); window.addEventListener("focus", onBack);
    return () => { document.removeEventListener("visibilitychange", onBack); window.removeEventListener("focus", onBack); };
  }, [strava.connected]);

  const connectStrava = async () => {
    setStrava((x) => ({ ...x, busy: true, msg: null }));
    try { window.location.assign(await stravaConnectURL()); } catch (e) { setStrava((x) => ({ ...x, busy: false, msg: { warn: true, text: e.message } })); }
  };
  const disconnectStrava = async () => {
    setStrava((x) => ({ ...x, busy: true }));
    try { await stravaDisconnect(); setStrava({ connected: false, athlete: null, lastSync: null, busy: false, msg: { text: t("Strava er afbrudt. Dine ture bliver stående.") } }); }
    catch (e) { setStrava((x) => ({ ...x, busy: false, msg: { warn: true, text: e.message } })); }
  };
  /* ---- Garmin (api/garmin.js): resting HR, sleep and HRV day by day from the runner's own Personal API key ---- */
  const [garmin, setGarmin] = useState({ connected: null, lastSync: null, busy: false, msg: null, key: "" });
  const garminRef = useRef({ synced: false });
  const wellnessRef = useRef(p.wellness); wellnessRef.current = p.wellness;
  // Days from Garmin take the file import's road: a 4-week-report-like table → weeks into the log, days into the store.
  // replaceHr = the range of a full sync that found resting HR: inside it Garmin's day values replace the stored ones,
  // and a stored resting HR on a day Garmin has none for goes (it came from an older, looser parser).
  // A sync only brings the days since the last one (from two days before it), so the week's resting HR, sleep and HRV
  // are averaged over every stored day of the touched weeks with the new days on top – not over the new days alone.
  const applyGarminDays = (allDays, replaceHr = null) => {
    const from = pRef.current?.historyFrom;
    const days = from ? Object.fromEntries(Object.entries(allDays || {}).filter(([d]) => d >= from)) : allDays; // nothing from before "Slet historik"
    const mondays = new Set(Object.keys(days).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).map((d) => ymd(mondayOf(parseLocal(d)))));
    const all = {};
    for (const [d, v] of Object.entries(wellnessRef.current || {})) {
      if (!mondays.has(ymd(mondayOf(parseLocal(d))))) continue;
      const x = { hr: v?.hr, sleep: v?.sleep, hrv: v?.hrv };
      if (replaceHr && d >= replaceHr.start && d <= replaceHr.end && !(days[d]?.hr > 0)) delete x.hr;
      all[d] = x;
    }
    for (const [d, v] of Object.entries(days)) all[d] = { ...(all[d] || {}), ...v };
    const csv = daysToWellnessCSV(all); if (!csv) return 0;
    let w; try { w = wellnessFromCSV(csv, "Garmin"); } catch { return 0; }
    const wl = wellnessIntoLog(logRef.current, [w]); saveLog(wl.log);
    setP((prev) => {
      let store = { ...(prev.wellness || {}) };
      if (replaceHr) for (const d of Object.keys(store)) if (d >= replaceHr.start && d <= replaceHr.end && store[d]?.hr != null && !(w.days?.[d]?.hr > 0)) { const { hr, ...rest } = store[d]; store[d] = rest; }
      return { ...prev, wellness: mergeWellnessDays(store, w.days || {}) };
    });
    return Object.keys(days).length;
  };
  // Bumped when the Garmin parsing learns a field: the next sync then asks for the whole first range again, so days the
  // old parser missed (resting HR before v2) still arrive.
  const GARMIN_V = 4; // 3: heartRate.restingValue also wrapped or as text · 4: resting HR only from the day or its heartRate section
  const garminLastAtRef = useRef(0); const garminBusyRef = useRef(false); // when this tab last asked Garmin, and whether it is asking now
  const runGarminSync = async (silent = false) => {
    garminLastAtRef.current = Date.now(); garminBusyRef.current = true;
    setGarmin((x) => ({ ...x, busy: true, msg: silent ? x.msg : null }));
    try {
      const full = (p.garminV || 0) < GARMIN_V;
      const r = await garminSync(full ? { full: true } : {});
      if (full && (r.found?.hr || r.found?.sleep || r.found?.hrv)) setP((prev) => ({ ...prev, garminV: GARMIN_V }));
      const f = r.found || {};
      const n = applyGarminDays(r.days || {}, r.full && f.hr > 0 ? r.range : null);
      const parts = [f.hr ? tn(f.hr, "1 dag med hvilepuls", "{n} dage med hvilepuls") : null, f.sleep ? tn(f.sleep, "1 nat med søvn", "{n} nætter med søvn") : null, f.hrv ? tn(f.hrv, "1 nat med HRV", "{n} nætter med HRV") : null].filter(Boolean);
      const unknown = r.fields ? Object.entries(r.fields).map(([k, v]) => `${k}: ${v.join(", ")}`).join(" · ") : "";
      const text = (n ? t("Hentede fra Garmin: {parts}.", { parts: parts.join(", ") }) : t("Garmin svarede, men der var ingen nye tal.")) + (r.source?.hr ? " " + t("Hvilepuls fra feltet {field}.", { field: r.source.hr }) : "");
      setGarmin((x) => ({ ...x, connected: true, lastSync: r.lastSync || x.lastSync, busy: false, msg: silent && n === 0 && !unknown ? x.msg : { warn: !!unknown, text: text + (unknown ? " " + t("Appen genkendte ikke felterne ({fields}). Send gerne den linje, så bliver det rettet.", { fields: unknown }) : "") + (r.missing?.length ? " " + t("Ikke tilgængeligt med din nøgle: {list}.", { list: r.missing.join(", ") }) : "") } }));
    } catch (e) { setGarmin((x) => ({ ...x, busy: false, connected: e.connected === false ? false : x.connected, msg: silent && e.status === 404 ? null : { warn: true, text: e.message } })); }
    finally { garminBusyRef.current = false; }
  };
  const connectGarmin = async () => {
    const key = garmin.key.trim(); if (!key) return;
    setGarmin((x) => ({ ...x, busy: true, msg: null }));
    try { await garminConnect(key); setGarmin((x) => ({ ...x, connected: true, key: "", busy: false })); await runGarminSync(); }
    catch (e) { setGarmin((x) => ({ ...x, busy: false, msg: { warn: true, text: e.message } })); }
  };
  const disconnectGarmin = async () => {
    setGarmin((x) => ({ ...x, busy: true }));
    try { await garminDisconnect(); setGarmin({ connected: false, lastSync: null, busy: false, key: "", msg: { text: t("Garmin er afbrudt, og nøglen er slettet her. Slet den også i Garmin Connect. Dine tal bliver stående.") } }); }
    catch (e) { setGarmin((x) => ({ ...x, busy: false, msg: { warn: true, text: e.message } })); }
  };
  // Once per load, after login and the cloud pull: is Garmin connected? Then fetch what is new.
  useEffect(() => {
    if (!user || !ready || !pulled || garminRef.current.synced) return;
    garminRef.current.synced = true;
    (async () => {
      try { const st = await garminStatus(); setGarmin((x) => ({ ...x, connected: st.connected, lastSync: st.lastSync })); if (st.connected) await runGarminSync(true); }
      catch { setGarmin((x) => ({ ...x, connected: false })); }
    })();
  }, [user?.id, ready, pulled]); // eslint-disable-line react-hooks/exhaustive-deps
  // Like Strava: a phone wakes the PWA instead of reloading it, so the once-per-load sync would not run again. Coming back
  // to the app (visible, focused) asks Garmin again when the last ask is over 15 minutes old – resting HR and sleep
  // arrive once a day, and each ask is a few calls to Garmin.
  const garminFnRef = useRef(null); garminFnRef.current = runGarminSync;
  useEffect(() => {
    if (!garmin.connected) return;
    const onBack = () => {
      if (document.visibilityState !== "visible" || garminBusyRef.current) return;
      if (Date.now() - garminLastAtRef.current < 15 * 60000) return;
      garminFnRef.current?.(true);
    };
    document.addEventListener("visibilitychange", onBack); window.addEventListener("focus", onBack);
    return () => { document.removeEventListener("visibilitychange", onBack); window.removeEventListener("focus", onBack); };
  }, [garmin.connected]);
  // Back from Strava (?code=…&state=…): exchange the code once the session is known, then sync.
  useEffect(() => {
    if (!user || !ready || !pulled) return;
    const q = new URLSearchParams(window.location.search);
    const code = q.get("code"), state = q.get("state"), scope = q.get("scope") || "";
    if (code && !stravaRef.current.exchanging) {
      stravaRef.current.exchanging = true;
      let expected = null; try { expected = localStorage.getItem(STRAVA_STATE_KEY); localStorage.removeItem(STRAVA_STATE_KEY); } catch { /* ignore */ }
      window.history.replaceState(null, "", window.location.pathname);
      setView("more"); setOpenMore("strava");
      if (expected && state && expected !== state) { setStrava((x) => ({ ...x, msg: { warn: true, text: t("Strava-svaret passede ikke til denne enhed. Prøv igen.") } })); return; }
      (async () => {
        setStrava((x) => ({ ...x, busy: true }));
        try { const r = await stravaExchange(code, scope); setStrava((x) => ({ ...x, connected: true, athlete: r.athlete, busy: false })); await runStravaSync(); }
        catch (e) { setStrava((x) => ({ ...x, busy: false, msg: { warn: true, text: e.message } })); }
      })();
      return;
    }
    if (stravaRef.current.synced) return;
    stravaRef.current.synced = true;
    (async () => {
      try { const st = await stravaStatus(); setStrava((x) => ({ ...x, connected: st.connected, athlete: st.athlete, lastSync: st.lastSync })); if (st.connected) await runStravaSync(true); }
      catch { setStrava((x) => ({ ...x, connected: false })); }
    })();
  }, [user?.id, ready, pulled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setUser(data.session?.user ?? null); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);
  const clock = () => new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  // The cloud row replaces this device's copy (nothing unsynced here).
  const sawRemote = (at) => { remoteAtRef.current = at; store.set("ultraplan-remote-at", at); };
  const adoptRemote = (remote) => {
    const rp = cleanProfile(remote.profile || {}), rl = cleanLog(remote.log || {}), ra = cleanActs(remote.activities || {});
    setPRaw(migrateProfile(rp)); logRef.current = rl; setLog(rl); actsRef.current = ra; setActs(ra);
    store.set("ultraplan-profile", rp); store.set("ultraplan-log", rl); store.set("ultraplan-activities", ra);
    metaRef.current = { updatedAt: remote.updatedAt }; store.set("ultraplan-meta", metaRef.current);
    pendingRef.current = emptyPending(); store.set("ultraplan-pending", pendingRef.current); sawRemote(remote.updatedAt);
    setSyncMsg(t("Hentet fra skyen {time}", { time: clock() }));
  };
  /* Push this device's data. If the cloud is newer than what this device last saw (another device wrote meanwhile),
     pull it first and lay only this device's own changes on top (merge.js) – never push an old copy over it.
     One push at a time; a change during a push pushes again after it. `fresh` = a cloud row already pulled. */
  const pushingRef = useRef(false); const pushAgainRef = useRef(false);
  const pushNow = async (fresh = null) => {
    if (!user) return;
    if (pushingRef.current) { pushAgainRef.current = true; return; }
    pushingRef.current = true;
    try {
      let cur = { profile: pRef.current, log: logRef.current, activities: actsRef.current };
      let remote = fresh;
      if (!remote && remoteAtRef.current > 0) { const meta = await pullRemoteMeta(user.id); if (meta && meta.updatedAt > remoteAtRef.current) remote = await pullRemote(user.id); }
      let merged = false;
      if (remote && remote.updatedAt > remoteAtRef.current) {
        const m = mergeSync({ remote: { profile: cleanProfile(remote.profile || {}), log: cleanLog(remote.log || {}), activities: cleanActs(remote.activities || {}) }, local: cur, pending: pendingRef.current });
        cur = { profile: migrateProfile(m.profile), log: m.log, activities: m.activities }; merged = true;
        setPRaw(cur.profile); logRef.current = cur.log; setLog(cur.log); actsRef.current = cur.activities; setActs(cur.activities);
        store.set("ultraplan-profile", cur.profile); store.set("ultraplan-log", cur.log); store.set("ultraplan-activities", cur.activities);
      }
      const sent = pendingRef.current;
      const stamp = Math.max(Date.now(), (remote?.updatedAt || 0) + 1, remoteAtRef.current + 1);
      await pushRemote(user.id, { ...cur, updatedAt: stamp });
      sawRemote(stamp); metaRef.current = { updatedAt: stamp }; store.set("ultraplan-meta", metaRef.current);
      if (pendingRef.current === sent) { pendingRef.current = emptyPending(); store.set("ultraplan-pending", pendingRef.current); } // a change during the push stays pending
      setSyncMsg(merged ? t("Nyere data fra en anden enhed er hentet og flettet med dine ændringer {time}.", { time: clock() }) : t("Gemt i skyen {time}", { time: clock() }));
    } catch (e) { setSyncMsg(t("Synk fejlede: {msg}", { msg: e.message })); }
    finally { pushingRef.current = false; if (pushAgainRef.current) { pushAgainRef.current = false; pushNow(); } }
  };
  // Wipe everything stored on this device. Used at logout and when a different account logs in, so two people
  // sharing a phone never see or upload each other's data.
  const clearLocal = () => {
    setPRaw(DEFAULT); setLog({}); setActs({}); metaRef.current = { updatedAt: 0 }; pendingRef.current = emptyPending(); remoteAtRef.current = 0;
    for (const k of ["ultraplan-profile", "ultraplan-log", "ultraplan-activities", "ultraplan-meta", "ultraplan-owner", "ultraplan-pending", "ultraplan-remote-at", "ultraplan-session", "ultraplan-suggest"]) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
  };
  // Indstillinger → Nulstil → Slet historik: a fresh start that stays one. Runs, log and the daily resting HR/sleep go (the
  // cloud follows through the sync), and p.historyFrom keeps older runs from coming back from Strava, Garmin or files.
  const deleteHistory = () => {
    if (!confirm(t("Slet alle ture, loggen, hvilepuls og søvn? Ældre ture hentes ikke igen. Kan ikke fortrydes."))) return;
    const today = ymd(new Date());
    pRef.current = { ...pRef.current, historyFrom: today };
    saveActs({}); saveLog({});
    setP((prev) => ({ ...prev, historyFrom: today, wellness: {} }));
    setImportMsg({ text: t("Historikken er slettet. Nye ture fra i dag kommer med som normalt.") });
  };
  const logout = async () => { await signOut(); clearLocal(); setSyncMsg(""); setAuthMsg(null); };
  // Delete the account (Indstillinger → Konto): two taps, then the server deletes connections, synced data and the login, and
  // the device is wiped. Required by app stores; also simply the runner's right.
  const [delAcc, setDelAcc] = useState({ ask: false, busy: false, msg: null });
  const deleteAccount = async () => {
    setDelAcc({ ask: true, busy: true, msg: null });
    try { await deleteMyAccount(); clearLocal(); setSyncMsg(""); setAuthMsg(null); setDelAcc({ ask: false, busy: false, msg: null }); window.alert(t("Din konto og alle dine data er slettet. Husk også at slette Garmin-nøglen i Garmin Connect, hvis du havde forbundet Garmin.")); }
    catch (e) { setDelAcc({ ask: true, busy: false, msg: e.message }); }
  };
  // On login: newest copy wins. A device that has never been used keeps nothing local, so the cloud copy is taken.
  useEffect(() => {
    if (!user || !ready) { pulledRef.current = false; setPulled(false); return; }
    (async () => {
      try {
        // Another account than the one this device's data belongs to (a friend's invitation link opened on a phone
        // that is already logged in, or a shared phone): wipe the device first, so nothing is shown to or uploaded
        // for the wrong person. The owner mark on disk catches it across restarts; the previous user in this tab
        // catches it when the session is swapped while the app is open.
        const owner = await store.get("ultraplan-owner");
        const switched = (owner && owner !== user.id) || (prevUserRef.current && prevUserRef.current !== user.id);
        if (switched) { clearLocal(); setSyncMsg(t("Skiftet til {who}. Data fra den tidligere konto er fjernet fra denne enhed.", { who: user.email || t("en anden konto") })); }
        prevUserRef.current = user.id;
        store.set("ultraplan-owner", user.id);
        // A pull that never answers (captive portal, flaky network) must not leave the app on the splash screen forever.
        const remote = await Promise.race([pullRemote(user.id), new Promise((_, rej) => setTimeout(() => rej(new Error(t("skyen svarede ikke – viser det, der ligger på enheden"))), 12000))]);
        const localAt = switched ? 0 : metaRef.current.updatedAt || 0;
        const known = !switched && remoteAtRef.current > 0; // this device knows which cloud version it last saw
        if (remote && known && remote.updatedAt > remoteAtRef.current) {
          // newer in the cloud than this device last saw: take it, with this device's own unsynced changes on top
          if (hasPending(pendingRef.current)) await pushNow(remote); else adoptRemote(remote);
        } else if (remote && !known && remote.updatedAt >= localAt) adoptRemote(remote); // first sync on this device: the old rule
        else if (localAt > 0 && (!remote || !known || hasPending(pendingRef.current))) await pushNow();
        pulledRef.current = true;
      } catch (e) { setSyncMsg(t("Synk fejlede: {msg}", { msg: e.message })); }
      setPulled(true);
    })();
  }, [user?.id, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // After any change: push, debounced.
  useEffect(() => {
    if (!user || !pulledRef.current || !dirty) return;
    const tmr = setTimeout(() => pushNow(), 1500);
    return () => clearTimeout(tmr);
  }, [dirty, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back in the foreground (a PWA open for days): is the cloud newer than what this device last saw? Then take it now,
  // before anything on this device is changed on top of an old copy (at most every 30 s).
  const lastCloudCheckRef = useRef(0);
  useEffect(() => {
    if (!user || !pulled) return;
    const onBack = async () => {
      if (document.visibilityState !== "visible" || Date.now() - lastCloudCheckRef.current < 30_000 || pushingRef.current) return;
      lastCloudCheckRef.current = Date.now();
      try {
        const meta = await pullRemoteMeta(user.id);
        if (!meta || !(remoteAtRef.current > 0) || meta.updatedAt <= remoteAtRef.current) return;
        const remote = await pullRemote(user.id); if (!remote) return;
        if (hasPending(pendingRef.current)) await pushNow(remote); else adoptRemote(remote);
      } catch { /* offline: the next push merges */ }
    };
    document.addEventListener("visibilitychange", onBack); window.addEventListener("focus", onBack);
    return () => { document.removeEventListener("visibilitychange", onBack); window.removeEventListener("focus", onBack); };
  }, [user?.id, pulled]); // eslint-disable-line react-hooks/exhaustive-deps
  const login = async (e) => {
    e?.preventDefault();
    if (cooldown > 0) return;
    try {
      await sendLoginLink(email.trim());
      setCodeSent(true); setCode(""); setCooldown(60);
      setAuthMsg({ text: t("Vi har sendt en mail til {email}. Står der en 6-cifret kode, så skriv den herunder. Ellers tryk på linket i mailen. Kig i spam, hvis den ikke dukker op inden for et minut.", { email: email.trim() }) });
    } catch (err) {
      const m = /after (\d+) seconds/i.exec(err.message || "");
      if (m) { setCooldown(+m[1]); setAuthMsg({ warn: true, text: t("Vent lidt, før du beder om en ny kode. Har du allerede fået en, kan du skrive den herunder.") }); setCodeSent(true); }
      else setAuthMsg({ warn: true, text: /fetch|network/i.test(err.message) ? t("Kunne ikke kontakte login-serveren. Tjek din internetforbindelse og prøv igen.") : err.message });
    }
  };
  const verify = async (e) => {
    e.preventDefault();
    if (code.replace(/\D/g, "").length < 6) { setAuthMsg({ warn: true, text: t("Koden har 6 cifre.") }); return; }
    try { await verifyCode(email.trim(), code); setAuthMsg(null); }
    catch (err) { setAuthMsg({ warn: true, text: /expired|invalid|otp/i.test(err.message) ? t("Koden er forkert eller udløbet. Bed om en ny.") : err.message }); }
  };
  const loginForm = (
    <>
      {!codeSent ? (
        <form onSubmit={login}>
          <label>{t("E-mail")}<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("dig@eksempel.dk")} autoFocus /></label>
          <button className="btn" type="submit" style={{ marginTop: 10, width: "100%" }} disabled={cooldown > 0}>{cooldown > 0 ? t("Send kode ({s} s)", { s: cooldown }) : t("Send kode")}</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <div className="muted" style={{ marginBottom: 6 }}>{t("Kode sendt til")} <b style={{ color: "var(--text)" }}>{email.trim()}</b></div>
          <label>{t("Kode fra mailen")}<input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" autoFocus className="code" /></label>
          <button className="btn" type="submit" style={{ marginTop: 10, width: "100%" }}>{t("Log ind")}</button>
          <div className="import-row" style={{ justifyContent: "space-between", marginTop: 10 }}>
            <button className="btn ghost" type="button" onClick={login} disabled={cooldown > 0}>{cooldown > 0 ? t("Send ny kode om {s} s", { s: cooldown }) : t("Send ny kode")}</button>
            <button className="btn ghost" type="button" onClick={() => { setCodeSent(false); setCode(""); setAuthMsg(null); }}>{t("Anden e-mail")}</button>
          </div>
        </form>
      )}
      {authMsg && <div className={`advice ${authMsg.warn ? "warn" : ""}`}>{authMsg.text}</div>}
    </>
  );

  const set = (k) => (e) => setP({ ...p, [k]: e.target.type === "number" ? +e.target.value : e.target.value });
  // Any chosen date snaps to the Monday of its week so the plan always starts on a Monday.
  const setStart = (str) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return; setP({ ...p, startDate: ymd(mondayOf(parseLocal(str))) }); };
  const shiftStart = (weeks) => setStart(ymd(addDays(parseLocal(p.startDate), weeks * 7)));
  const [schedTab, setSchedTab] = useState("A");
  const sched = (p.altWeeks ? p.sched?.[schedTab] : p.sched?.A) || defaultSched();
  const setDay = (i, patch) => { const k = p.altWeeks ? schedTab : "A"; const next = sched.map((d, j) => (j === i ? { ...d, ...patch } : d)); setP({ ...p, sched: { ...(p.sched || {}), [k]: next } }); };
  const toggle = (key, d) => { const s = new Set(p[key]); s.has(d) ? s.delete(d) : s.add(d); setP({ ...p, [key]: [...s].sort() }); };

  // The runner's easy pace sizes the hard sessions' steps (sessions.js). It comes from the insights, which need the
  // plan, so it is kept in state and the plan is rebuilt once when it changes (it does not depend on the hard day's km).
  const [planPace, setPlanPace] = useState(null);
  const paceE = planPace || easyPaceFor(p.level);
  // The coach plan only when the runner chose it (p.coachMode === true). The bundled plan is the owner's coach's
  // Hammer Trail plan: it is offered only to a profile that has had it (coachAvailable) or imported its own.
  const plan = useMemo(() => (p.coachMode === true ? buildCoachPlan(p) : buildPlan(p, { easyPaceMinKm: paceE })), [p, paceE]);
  const coachAvailable = p.coachMode === true || !!p.coachAvailable || !!p.coachPlan?.data;
  const CP = useMemo(() => activeCoachPlan(p), [p.coachPlan]); // eslint-disable-line react-hooks/exhaustive-deps
  const liftDays = plan.coach ? CP.week.liftDays : p.liftDays;
  // Hybrid is an opt-in style for the app's own plan; the coach plan ignores it (its days, km and sessions stay).
  const mode = plan.coach ? "race" : modeOf(p);
  // Strength as a goal of its own (hybrid, or strength only): the split program with up to 6 sessions (strength.js).
  const hybrid = mode === "hybrid" || mode === "strength";
  // A race ahead (the coach plan always has one): the countdown, Løbsdag and the forecast need it.
  const hasRace = plan.coach || ((mode === "race" || mode === "hybrid") && !!p.raceDate && p.raceDate >= ymd(new Date()));
  const liftLetter = (i) => { if (plan.coach && CP.strength.byDay[i]) return CP.strength.byDay[i].key; const k = liftDays.indexOf(i); return k >= 0 && k < (hybrid ? 6 : 3) ? "ABCDEF"[k] : ""; };
  const liftName = (i) => { const l = liftLetter(i); return t(l ? `Styrke ${l}` : "Styrke"); };
  const liftShort = (i) => "S" + liftLetter(i); // "SA"/"SB" in the small week strip
  const maxHR = p.maxHR || Math.round(p.sex === "f" ? 206 - 0.88 * p.age : 211 - 0.64 * p.age);
  const hp = { maxHR, restHR: p.restHR }; // zones by heart-rate reserve (Karvonen) when the resting HR is known – hr.js
  const bmr = bmrOf({ weight: +p.weight, height: +p.height, age: +p.age, sex: p.sex });
  // Calendar days from today's date to the race date, not from the clock: counted from midnight, so the number only
  // changes when the date does (rounding absorbs the hour lost or gained when summer time starts or ends).
  const daysToRace = Math.max(0, Math.round((parseLocal(p.raceDate) - parseLocal(ymd(new Date()))) / 86400000));
  // A PWA that stays open runs old code after a deploy: on return (and once after load) compare the deployed bundle's
  // name with the one running, and offer a reload.
  const [updateReady, setUpdateReady] = useState(false);
  const updateCheckedRef = useRef(0);
  useEffect(() => {
    const running = [...document.scripts].map((x) => x.src).find((x) => /\/assets\/index-/.test(x));
    if (!running) return;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - updateCheckedRef.current < 5 * 60000) return;
      updateCheckedRef.current = Date.now();
      try { const html = await (await fetch("/index.html", { cache: "no-store", signal: timeoutSignal(10_000) })).text(); const m = /\/assets\/index-[^"']+\.js/.exec(html); if (m && !running.endsWith(m[0])) setUpdateReady(true); } catch { /* offline */ }
    };
    const t1 = setTimeout(check, 30_000); document.addEventListener("visibilitychange", check); window.addEventListener("focus", check);
    return () => { clearTimeout(t1); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, []);
  // An app left open overnight must notice the new day: a tick on the date, checked every minute and on return.
  const [dayTick, setDayTick] = useState(() => ymd(new Date()));
  useEffect(() => {
    const check = () => { const d = ymd(new Date()); setDayTick((x) => (x === d ? x : d)); };
    const id = setInterval(check, 60_000); document.addEventListener("visibilitychange", check); window.addEventListener("focus", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, []);
  const todayKey = ymd(thisMonday());
  // The next event from the coach plan (today included), for the countdown on I dag.
  const nextEvent = useMemo(() => { if (p.coachMode !== true) return null; const today = ymd(new Date()); const e = activeCoachPlan(p).events.find((x) => x.date >= today && !x.main); return e ? { ...e, days: Math.round((parseLocal(e.date) - parseLocal(today)) / 86400000) } : null; }, [p.coachPlan, p.coachMode, dayTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastPlanRow = plan.rows[plan.rows.length - 1];
  const curBase = plan.rows.find((r) => r.key === todayKey) || (todayKey > lastPlanRow.key ? lastPlanRow : plan.rows[0]);
  const todayStr = ymd(new Date());
  const beforePlan = todayKey < plan.rows[0].key;   // the plan has not started yet
  // The coach's plan covers this race but is switched off (the questionnaire and an applied AI proposal switch it off):
  // say so on "I dag" and "Plan", with the week the coach's plan is at, and one tap to switch back.
  const coachNow = CP.weeks.filter((w) => w.start <= todayKey).length;
  const coachOffer = !plan.coach && coachAvailable && p.raceDate === CP.race.date && todayKey <= CP.race.date ? { now: coachNow, weeks: CP.weeks.length, start: parseLocal(CP.weeks[0].start) } : null;
  const useCoachPlan = () => setP({ ...p, coachMode: true, coachAvailable: true });
  // Indstillinger → Træningsform. Leaving the coach plan asks first; "Kun styrke" starts with at least 3 strength days.
  const chooseMode = (k) => {
    if (plan.coach && !confirm(t("Slå trænerplanen fra og træn med {mode}?", { mode: t(MODES.find(([x]) => x === k)[1]) }))) return;
    setP((prev) => ({ ...prev, mode: k, style: k === "hybrid" ? "hybrid" : "ultra", coachMode: false,
      ...(k === "strength" && (prev.liftDays || []).length < 3 ? { liftDays: pickLiftDays(prev.sched?.A || [], { longDay: prev.longDay, qualityDay: prev.qualityDay, count: 3 }) } : {}) }));
  };
  const coachOfferBox = coachOffer && (
    <div className="advice warn coach-offer">
      <b>{t("Du ser en plan, appen har beregnet")}</b> {t("({n} uger fra {date}).", { n: plan.weeks, date: fmt(plan.rows[0].wkStart) })} {t("Din træners plan har {n} uger fra {date}{today}. Skift, hvis du følger træneren.", { n: coachOffer.weeks, date: fmt(coachOffer.start), today: coachOffer.now >= 1 && coachOffer.now <= coachOffer.weeks ? t(" og er i dag på uge {i} af {n}", { i: coachOffer.now, n: coachOffer.weeks }) : "" })}
      <div style={{ marginTop: 8 }}><button type="button" className="btn" onClick={useCoachPlan}>{t("Brug trænerplanen")}</button></div>
    </div>
  );
  const afterRace = !!p.raceDate && todayStr > p.raceDate && (plan.coach || mode === "race" || mode === "hybrid"); // the race is behind us (no race: never)
  const startD = parseLocal(plan.rows[0]?.key || p.startDate); // the plan's own first Monday (the coach plan has its own start)
  const planStartKey = ymd(startD);
  const curSchedLabel = curBase.schedLabel;

  /* ---- Strava / Garmin import ---- */
  // Write weekly totals from the imported activities into the log. Imported km always win for weeks that have activities;
  // RPE is only estimated where the user has not typed one.
  const applyActivities = (rawActs, includeHikes, base = logRef.current) => {
    // the same filter as saveActs: the week totals used to be built from the unfiltered list, so a run that was not
    // kept (older than "Slet historik", or deleted) still came back as km in the week
    const nextActs = keepActs(rawActs);
    const weeks = weeklyTotals(nextActs, { includeHikes, maxHR, restHR: p.restHR });
    const n = { ...base };
    for (const [k, v] of Object.entries(n)) if (v.auto && !weeks[k]) { const { km, auto, rpeAuto, rpe, n: _n, xmin, xn, xload, vert, ekm, ...rest } = v; n[k] = rpeAuto ? rest : { ...rest, ...(rpe != null ? { rpe } : {}) }; }
    for (const [k, w] of Object.entries(weeks)) {
      const l = n[k] || {};
      const rpe = l.rpe != null && l.rpe !== "" && !l.rpeAuto ? l.rpe : w.rpe ?? l.rpe;
      const { xmin, xn, xload, vert: _v, ekm: _e, ...keep } = l;
      // km and RPE only when the week has runs; a week with only strength keeps a typed km untouched.
      const runPart = w.n ? { km: w.km, n: w.n, auto: true, ...(w.vert > 0 ? { vert: w.vert, ekm: w.ekm } : {}), ...(rpe != null ? { rpe, rpeAuto: !(l.rpe != null && l.rpe !== "" && !l.rpeAuto) } : {}) } : (l.auto ? (() => { const { km, auto, rpeAuto, rpe: r0, n: _n, vert, ekm, ...rest } = l; return { ...rest, ...(!rpeAuto && r0 != null ? { rpe: r0 } : {}) }; })() : {});
      n[k] = { ...keep, ...runPart, ...(w.xn ? { xmin: w.xmin, xn: w.xn, xload: w.xload } : {}) };
    }
    saveLog(n);
    return weeks;
  };
  const onFiles = (e) => importFiles(Array.from(e.target.files || []));
  const [pasteText, setPasteText] = useState(""); // the file's text pasted by hand, for phones whose picker will not hand a CSV over
  const importFiles = async (files) => {
    if (!files.length) return;
    setImporting(true); setImportMsg(null);
    await new Promise((r) => setTimeout(r, 50)); // let the "Læser…" state paint
    const errors = []; let parsed = []; const wellness = [];
    for (const f of files) {
      try {
        // Garmin's Sleep.csv or a resting-HR table goes into the weekly log; everything else is activities.
        // Reports (Sleep.csv, VO2 max, HRV, resting HR, weight …) go into the weekly log; a report the app has no numbers
        // from (pace, distance, fitness age …) throws a clear message instead of falling into the activity parser.
        // An Excel file is read sheet by sheet; each sheet is routed like a CSV file would be.
        if (/^image\//.test(f.type || "") || /\.(jpe?g|png|gif|heic|webp)$/i.test(f.name)) { errors.push(t("{name} er et billede. Appen læser tal, ikke skærmbilleder: hent rapporten som CSV fra connect.garmin.com (⋮ øverst til højre → Eksportér) og vælg den her.", { name: f.name })); continue; }
        const allSheets = /\.xlsx$|\.xlsm$/i.test(f.name) ? await readExcel(f) : /\.csv$/i.test(f.name) ? [{ name: f.name, text: decodeText(await f.arrayBuffer()) }] : null;
        if (!allSheets) { parsed = parsed.concat(await parseFile(f)); continue; }
        // The coach's program workbook (a Plan tab next to a Tracker tab) is a plan, not a log: nothing from it goes
        // into the app's log – the Tracker tab least of all. The plan is imported under Indstillinger → Trænerplan.
        const tabName = (sh) => (/\(([^)]*)\)\s*$/.exec(sh.name)?.[1] || sh.name).trim();
        if (allSheets.length > 1 && allSheets.some((sh) => /^plan$/i.test(tabName(sh))) && allSheets.some((sh) => /tracker/i.test(tabName(sh)))) { errors.push(t("{name} er trænerens program. Planen hentes under Indstillinger → Trænerplan; Tracker-fanen importeres aldrig til loggen.", { name: f.name })); continue; }
        const sheets = allSheets.filter((sh) => !/tracker/i.test(tabName(sh)));
        if (!sheets.length) { errors.push(t("{name}: kun en Tracker-fane, og den importeres ikke. Appen fører sin egen log.", { name: f.name })); continue; }
        // A workbook may carry side sheets (notes, goals); their errors are only shown when no sheet gave anything.
        const sheetErrors = []; let gotSheet = false;
        for (const sh of sheets) {
          try {
            if (isWellnessCSV(sh.text) || isReportCSV(sh.text)) wellness.push(wellnessFromCSV(sh.text, sh.name));
            else parsed = parsed.concat(activitiesFromCSV(sh.text, sh.name));
            gotSheet = true;
          } catch (err) { sheetErrors.push(err?.message || t("{name}: kunne ikke læses.", { name: sh.name })); }
        }
        if (!gotSheet) errors.push(...sheetErrors);
      } catch (err) { errors.push(err?.message || t("{name}: kunne ikke læses.", { name: f.name })); console.error("import", f.name, err); }
    }
    // Built on the newest log/activities/profile, not the ones captured when the import started: coming back from the
    // file picker starts a silent Strava sync, and its runs must not be lost to this import's older copy.
    let logBase = logRef.current; let got = {}; let skippedCols = []; let daysN = 0;
    if (wellness.length) {
      // imported values win where the user has not typed a number (import.js wellnessIntoLog)
      const wl = wellnessIntoLog(logRef.current, wellness); const n = wl.log; got = wl.got; skippedCols = wl.skipped;
      logBase = n; if (!parsed.length) saveLog(n);
      // Daily rows (a 4-week report) go to the profile's day store, for the day-by-day chart and the coach.
      const days = Object.assign({}, ...wellness.map((w) => w.days || {}));
      daysN = Object.keys(days).length;
      if (daysN) setP((prev) => ({ ...prev, wellness: mergeWellnessDays(prev.wellness, days) }));
    }
    const merged = mergeActivities(actsRef.current, parsed);
    const { next, removed } = dedupeStore(merged.next);
    const added = merged.added, swapped = merged.replaced + removed, enriched = merged.enriched;
    let weeks = {};
    if (parsed.length) { saveActs(next); weeks = applyActivities(next, p.includeHikes, logBase); }
    const runs = parsed.filter((a) => a.kind === "run").length, hikes = parsed.filter((a) => a.kind === "hike").length, other = parsed.length - runs - hikes;
    const gotText = Object.values(got).map((g) => t("{label} for {n} uger", { label: g.label, n: g.n })).join(", ");
    // A FIT file the watch never closed (no summary) is rebuilt from its samples: say so, the numbers are the app's.
    const rebuiltText = parsed.filter((a) => a.rebuilt).map((a) => " " + t("{name} var ikke afsluttet på uret. Turen er regnet ud fra urets målinger: {km} km, {min} min, puls {hr}.", { name: a.name || a.file, km: a.km, min: a.min, hr: a.hr ?? "–" })).join("");
    const wellText = wellness.length ? " " + t("{got} lagt i loggen.", { got: gotText.charAt(0).toUpperCase() + gotText.slice(1) }) + (daysN ? " " + t("{n} dage på Overblik.", { n: daysN }) : "") + (skippedCols.length ? " " + t("Sprunget over: {list}.", { list: [...new Set(skippedCols)].slice(0, 5).join(", ") }) : "") : "";
    setImportMsg({
      warn: errors.length > 0 || (parsed.length === 0 && !wellness.length),
      text: parsed.length === 0 && !wellness.length && errors.length ? errors.join(" ")
        : parsed.length === 0 && !wellness.length ? t("Filen blev læst, men ingen rækker havde både dato og distance over 0. Tjek at det er Stravas activities.csv, Garmins CSV-eksport eller en GPX/TCX-fil.")
        : parsed.length === 0 ? wellText.trim() + (errors.length ? " " + errors.join(" ") : "")
        : t("Læste {n} aktiviteter ({runs} løb{hikes}{other}), {added} nye{swapped}. {weeks} uger i loggen har nu km fra dit ur.", { n: parsed.length, runs, hikes: hikes ? t(", {n} vandring", { n: hikes }) : "", other: other ? t(", {n} andet", { n: other }) : "", added, swapped: (swapped ? t(", {n} indtastede erstattet af urets udgave", { n: swapped }) : "") + (enriched ? tn(enriched, ", 1 pas fik puls eller stigning fra filen", ", {n} pas fik puls eller stigning fra filen") : ""), weeks: Object.keys(weeks).length }) + wellText + rebuiltText + (errors.length ? " " + errors.join(" ") : ""),
    });
    if (fileRef.current) fileRef.current.value = "";
    setImporting(false);
  };
  const actList = useMemo(() => Object.values(acts).sort((x, y) => (x.date < y.date ? 1 : -1)), [acts]);
  /* ---- coach plan import: replaces only the plan (p.coachPlan), never the log ---- */
  const [planMsg, setPlanMsg] = useState(null);
  const planFileRef = useRef(null);
  const importPlan = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try {
      const raw = await coachPlanFromFile(f, p.coachPlan?.data || null); const cp = normalizeCoachPlan(raw);
      setP({ ...p, coachMode: true, coachAvailable: true, coachPlan: { data: raw, importedAt: new Date().toISOString(), fileName: f.name } });
      setPlanMsg({ text: t("Planen er opdateret fra {file}: {w} uger, {e} events{v}. Loggen er ikke rørt.", { file: f.name, w: cp.weeks.length, e: cp.events.length, v: cp.version ? ` · ${cp.version}` : "" }) });
    } catch (err) { setPlanMsg({ warn: true, text: err.message }); }
    if (planFileRef.current) planFileRef.current.value = "";
  };
  const resetPlan = () => { if (!confirm(t("Gå tilbage til den indbyggede trænerplan? Loggen bliver stående."))) return; const { coachPlan: _c, ...rest } = p; setP(rest); setPlanMsg({ text: t("Den indbyggede plan bruges igen. Loggen er ikke rørt.") }); };
  const [incEdit, setIncEdit] = useState(null); // { id, value } while the incline of a stored run is being set
  const saveIncline = (id) => { const a = acts[id]; if (!a || !incEdit) return; const next = { ...acts, [id]: withIncline(a, incEdit.value) }; saveActs(next); applyActivities(next, p.includeHikes); setIncEdit(null); };
  // Floors on a stair session, typed after the fact: Strava does not send them.
  const saveFloors = (id, v) => { const a = acts[id]; if (a) saveActs({ ...acts, [id]: withFloors(a, v) }); };
  // Quick RPE: one tap sets how hard today's run(s) felt; the week's RPE and load follow (a typed week RPE still wins).
  const setRpeFor = (list, n) => { const next = { ...acts }; for (const a of list) next[a.id] = { ...a, rpe: n }; saveActs(next); applyActivities(next, p.includeHikes); };
  // An imported session leaves a tombstone, so the next Strava or Garmin sync (or the same file again) does not bring
  // it back; a session typed by hand is simply gone and can be typed again.
  const removeActivity = (id) => { const a = acts[id]; const next = { ...acts }; delete next[id]; if (a && a.source !== "Manuel") { const removed = addRemoved(pRef.current?.removed, a); pRef.current = { ...pRef.current, removed }; setP((prev) => ({ ...prev, removed })); } saveActs(next); applyActivities(next, p.includeHikes); };

  /* ---- day-by-day logging for the current week ---- */
  const [dayEdit, setDayEdit] = useState(null); // { key: Monday of the week, i: weekday index }
  const [dayForm, setDayForm] = useState({ km: "", min: "", rpe: "", type: null, incline: "", floors: "" });
  const [dayMsg, setDayMsg] = useState(null);
  const [openWeek, setOpenWeek] = useState(null); // week expanded day-by-day in the log
  const [showPre, setShowPre] = useState(false);
  // How to run the week: the hard session with its zone, the long run, the easy runs with the runner's own pace.
  // Used for the current week on Plan and for any week unfolded under "Alle uger".
  const [guideFull, setGuideFull] = useState({}); // weeks whose how-to text is unfolded (titles always show)
  // A hard session as its steps: warm-up, strides, the work, cool-down – each with time and km – then the total and
  // how it should feel. Falls back to the plain text for days that are not step sessions.
  const kmFmt = (x) => x.toLocaleString(locale(), { maximumFractionDigits: 1 });
  const stepList = (g) => (g.parts ? (
    <div className="steps-wrap">
      <ol className="steps">{g.parts.map((pt) => <li key={pt.key} className={`step step-${pt.key}`}><span className="step-name"><b>{pt.label}</b><small>{pt.zone}</small></span><span className="step-meta"><b>{t("{min} min", { min: pt.min })}</b><small>{kmFmt(pt.km)} km</small></span></li>)}</ol>
      <p className={`step-total ${g.over ? "warn" : ""}`}>{g.total}</p>
      <p className="step-about">{g.about}</p>
    </div>
  ) : <p>{g.text}</p>);
  const renderGuide = (r) => { const full = !!guideFull[r.key]; return (
    <div className={`guide ${full ? "" : "compact"}`}>
      {Object.entries(r.events || {}).map(([d, e]) => <div key={e.date} className="event"><b>★ {e.name} {dayLow(+d)}{e.km ? ` · ${e.km} km` : ""}</b><span className="zone">{[e.kind === "walk" ? t("Gang") : t("Løb"), e.start ? t("start {time}", { time: e.start }) : null, e.hours ? `${e.hoursEst ? "~" : ""}${t("{h} timer", { h: fmtHours(e.hours) })}` : null].filter(Boolean).join(" · ")}</span><p>{e.result ? `✓ ${t("Gennemført")}: ${[e.result.km ? `${e.result.km} km` : null, e.result.total || null, e.result.ascent ? `${e.result.ascent} m+` : null].filter(Boolean).join(" · ")}. ` : ""}{e.note || t("Eventet erstatter planens dag.")}{(e.hours || 0) > 6 ? ` ${t("Over 6 timer: ugen efter er sat til restitution.")}` : ""}</p></div>)}
      {r.recovery && <div className="event"><b>{t("Restitution efter {name}", { name: r.recovery.after })}</b><p>{r.recovery.planned > r.km ? t("Ugen er sat ned fra {from} til {km} km, kun rolige ture, ingen back-to-back. Mærk efter i benene før hvert pas.", { from: r.recovery.planned, km: r.km }) : t("Træneren har planlagt ugen som restitution: {km} km, kun rolige ture. Mærk efter i benene før hvert pas.", { km: r.km })}</p></div>}
      {r.isRace ? <div><b>{t("Løbsuge")}</b><p>{t(r.focus)}</p></div>
        : r.qDay != null && r.days[r.qDay] > 0 ? (() => { const g = describeSession(r.quality, { ...hp, easyPace: insights.summary.easyPace, easyPaceMinKm: paceE, km: r.days[r.qDay] }); return <div><b>{t("Hård session {day} · {quality}", { day: dayLow(r.qDay), quality: sessionName(r.quality) })}</b><span className="zone">{g.zone}</span>{stepList(g)}</div>; })()
        : null}
      {r.longDay != null && r.lng > 0 && !r.isRace && <div><b>{t("Lang tur {day} · {km} km", { day: dayLow(r.longDay), km: r.lng })}</b><p>{describeLong({ km: r.lng, carbs: r.phase === "Ultra-prep" ? "60–90" : "40–60", ...hp, phase: r.phase })}</p>{(() => { const l = longRunPlan({ km: r.lng, easyPaceMinKm: insights.summary.easyPaceMinKm, phase: r.phase, raceKm: p.raceKm, raceVert: p.raceVert }); return l ? <p className="fuel">{l}</p> : null; })()}</div>}
      {r.sun > 0 && r.longDay != null && <div><b>{t("Back-to-back {day} · {km} km", { day: dayLow((r.longDay + 1) % 7), km: r.sun })}</b><p>{t("Dagen efter den lange tur, på trætte ben: puls under {hr}, gå stigningerne, {carbs} g kulhydrat i timen.", { hr: hrAt(0.7, hp), carbs: r.phase === "Ultra-prep" ? "60–90" : "40–60" })}</p></div>}
      {full && !r.isRace && liftDays.map((i) => { const sp = strengthFor(r); const k = liftDays.indexOf(i); const ses = sp.sessions.length ? sp.sessions[k % sp.sessions.length] : null; if (!ses) return null; return <div key={i} className="lift"><b>{ses.name} {dayLow(i)}{ses.focus ? ` · ${ses.focus}` : ""}</b>{ses.minutes ? <span className="zone">{t("ca. {n} min", { n: ses.minutes })}</span> : null}<p>{ses.exercises.map((e) => e.label || e.name).join(" · ")}{r.days[i] > 0 ? ` ${t("(efter løbeturen)")}` : ""}</p></div>; })}
      {full && (() => { const easy = r.days.filter((v, i) => v > 0 && i !== r.qDay && i !== r.longDay && !(r.sun > 0 && i === (r.longDay + 1) % 7)); if (!easy.length) return null; const list = easy.length > 1 ? `${easy.slice(0, -1).join(", ")} ${t("og")} ${easy[easy.length - 1]}` : String(easy[0]); return <div><b>{t("Rolige ture")} · {list} km</b><p>{describeEasy({ km: list, ...hp, easyPace: insights.summary.easyPace })}</p></div>; })()}
      <button type="button" className="linkbtn guide-more" aria-expanded={!!guideFull[r.key]} onClick={() => setGuideFull((g) => ({ ...g, [r.key]: !g[r.key] }))}>{guideFull[r.key] ? t("Skjul forklaringen") : t("Sådan gør du ›")}</button>
    </div>
  ); };
  const [openRace, setOpenRace] = useState(false); // "Løbsdag" under Plan; opened from the countdown in the top bar
  const goRaceDay = () => { setOpenRace(true); setView("plan"); setOpenMore(null); setTimeout(() => { try { document.getElementById("raceday")?.scrollIntoView({ block: "start" }); } catch { /* ignore */ } }, 60); };
  const exportICS = async () => { const { planToICS, downloadICS } = await import("./ics.js"); downloadICS(planToICS({ rows: plan.rows.map((r) => (adjRow && r.key === adjRow.key ? adjRow : r)), liftDays, liftName, race: { name: p.raceName, km: p.raceKm }, dayFor: (key, i) => ymd(addDays(parseLocal(key), i)) }), `ultraplan-${p.raceName ? p.raceName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "plan"}.ics`); };
  const [showPast, setShowPast] = useState(false); // finished weeks in "Alle uger" (they are also in the Log)
  const [showAllWeeks, setShowAllWeeks] = useState(false); // "Alle uger" shows this week + 3 ahead until asked for the rest
  const [openPlanWeek, setOpenPlanWeek] = useState(null); // week expanded in "Alle uger"   // weeks before the plan in the log (empty ones hidden by default)
  const counted = (x) => { const k = kind(x.type); return k === "run" || (k === "hike" && p.includeHikes); };
  const actsByDay = useMemo(() => { const m = {}; for (const x of Object.values(acts)) { if (!counted(x)) continue; (m[x.day] ||= []).push(x); } return m; }, [acts, p.includeHikes]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sessions without km (strength, HIIT, cycling …) by day, so a day with one is not shown as skipped.
  const otherByDay = useMemo(() => { const m = {}; for (const x of Object.values(acts)) { if (counted(x) || !(x.min > 0 || (kind(x.type) === "hike" && x.km > 0))) continue; (m[x.day] ||= []).push(x); } return m; }, [acts, p.includeHikes]); // eslint-disable-line react-hooks/exhaustive-deps
  // One letter for the strip tile (S styrke, G gang, H HIIT, C cykling, A andet – the plan's own "SA"/"SB" style), "+1" when
  // there is more than one session; the full text sits in the tile's title.
  const otherShort = (list) => { const l = actLabel(list[0]).charAt(0).toUpperCase(); return list.length > 1 ? `${l}+${list.length - 1}` : l; };
  const otherText = (list) => (list || []).map((x) => `${actLabel(x)}${x.km > 0 ? ` ${x.km} km` : ""}${x.min ? ` ${x.min} min` : ""}${x.floors ? ` · ${floorsText(x.floors)}` : ""}`).join(", ");
  const dayKmFor = (key) => { const d0 = parseLocal(key); return [0, 1, 2, 3, 4, 5, 6].map((i) => Math.round((actsByDay[ymd(addDays(d0, i))] || []).reduce((s, x) => s + x.km, 0) * 10) / 10); };
  const dayKm = dayKmFor(curBase.key);
  const isEditing = (key, i) => dayEdit?.key === key && dayEdit.i === i;
  // type: a named button ("Log dagens tur", "Log styrken") preselects its type; a tap on a day opens the chooser.
  // Quick log (quicklog.js): a typed or dictated sentence fills the form; the runner still checks it and presses Gem.
  const [quick, setQuick] = useState(""); const [quickMiss, setQuickMiss] = useState(false); const [listening, setListening] = useState(false);
  const applyQuick = (text) => { const q = parseQuick(text); if (!q) { setQuickMiss(!!String(text).trim()); return; } setQuickMiss(false); setQuick(""); setDayForm((f) => ({ ...f, type: q.type, km: q.km === "" ? "" : String(q.km), min: q.min === "" ? "" : String(q.min), rpe: q.rpe === "" ? "" : String(q.rpe), floors: q.floors ? String(q.floors) : "" })); };
  const listen = () => { const C = speechCtor(); if (!C || listening) return; try { const rec = new C(); rec.lang = getLang() === "en" ? "en-US" : "da-DK"; rec.interimResults = false; rec.maxAlternatives = 1; rec.onresult = (e) => { const text = e.results?.[0]?.[0]?.transcript || ""; setQuick(text); applyQuick(text); }; rec.onend = () => setListening(false); rec.onerror = () => setListening(false); setListening(true); rec.start(); } catch { setListening(false); } };
  const openDay = (key, i, type = null, edit = null) => {
    const closing = isEditing(key, i);
    const a = edit ? acts[edit] : null; // a typed session to correct: the form starts with its numbers and replaces it on save
    setDayEdit(closing ? null : { key, i, replace: a ? a.id : null });
    setDayForm(a ? { km: a.km || "", min: a.min || "", rpe: a.rpe || "", type: a.type, incline: a.incline || "", floors: a.floors || "" } : { km: "", min: "", rpe: "", type, incline: "", floors: "" }); setDayMsg(null);
    if (!closing) setTimeout(() => { try { document.querySelector(".dayform")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch { /* ignore */ } }, 60);
  };
  const saveDay = (e) => {
    e.preventDefault();
    const isRun = dayForm.type === "Run", isWalk = dayForm.type === "Walk";
    if (!dayEdit || !dayForm.type || (isRun ? !(+dayForm.km > 0) : !(+dayForm.min > 0))) return;
    const act = manualActivity({ day: ymd(addDays(parseLocal(dayEdit.key), dayEdit.i)), km: isRun || isWalk ? dayForm.km : 0, min: dayForm.min, rpe: dayForm.rpe, type: dayForm.type, incline: isRun ? dayForm.incline : 0, floors: isStairs(dayForm) ? dayForm.floors : 0 });
    const base = dayEdit.replace && acts[dayEdit.replace] ? Object.fromEntries(Object.entries(acts).filter(([id]) => id !== dayEdit.replace)) : acts;
    const { next, added } = mergeActivities(base, [act]);
    if (!added) { setDayMsg({ warn: true, text: isRun ? t("Der er allerede en tur den dag med omtrent samme distance. Slet den først, hvis den er forkert.") : t("Der er allerede et pas af den slags den dag med omtrent samme varighed. Slet det først, hvis det er forkert.") }); return; }
    saveActs(next); applyActivities(next, p.includeHikes);
    setDayForm({ km: "", min: "", rpe: "", type: null, incline: "", floors: "" }); setDayMsg(null); setDayEdit(null); // saved: close the form, the day tile shows the result
  };
  // The small form for one day. planKm is what the plan asked for that day (null for weeks before the plan).
  const isFuture = (key, i) => ymd(addDays(parseLocal(key), i)) > todayStr;
  const tapTitle = (key, i) => (isFuture(key, i) ? t("Tryk for at se, hvad dagen byder på") : t("Tryk for at logge eller rette"));
  // A day that has not come yet: what the plan asks for, in one card. Nothing can be logged ahead of time.
  const renderDayPreview = (r, i) => {
    const day = ymd(addDays(parseLocal(r.key), i));
    const v = r.days[i] || 0; const d = r.sched?.[i] || {}; const lift = liftDays.includes(i);
    const long = i === r.longDay && v > 0, hard = i === r.qDay && v > 0, b2b = r.sun > 0 && i === (r.longDay + 1) % 7 && v > 0;
    const raceDay = day === p.raceDate;
    const hrCap = hrAt(0.7, hp); const carbs = r.phase === "Ultra-prep" ? "60–90" : "40–60";
    const pace = insights.summary.easyPace;
    const lines = [];
    const ev = r.events?.[i];
    if (raceDay) lines.push([`${p.raceName || t("Løbet")} · ${p.raceKm} km`, t("Start absurd roligt, gå hver stigning, spis fra minut 30.")]);
    else if (ev) lines.push([`★ ${ev.name}${ev.km ? ` · ${ev.km} km` : ""}`, [ev.kind === "walk" ? t("Gang") : t("Løb"), ev.start ? t("start {time}", { time: ev.start }) : null, ev.hours ? `${ev.hoursEst ? "~" : ""}${t("{h} timer", { h: fmtHours(ev.hours) })}` : null, ev.note || null].filter(Boolean).join(" · ")]);
    else if (hard) { const g = describeSession(r.quality, { ...hp, easyPace: pace, easyPaceMinKm: paceE, km: v }); lines.push([t("Hård session {km} km · {quality}", { km: v, quality: sessionName(r.quality) }), g.zone]); }
    else if (long) lines.push([t("Lang tur {km} km", { km: v }), t("Puls under {hr} · gå stigningerne · {carbs} g kulhydrat/t", { hr: hrAt(0.75, hp), carbs })]);
    else if (b2b) lines.push([t("Back-to-back {km} km", { km: v }), t("På trætte ben · puls under {hr}", { hr: hrCap })]);
    else if (v > 0) lines.push([t("Rolig tur {km} km", { km: v }), pace ? t("Snakketempo · puls under {hr} · ca. {pace}/km", { hr: hrCap, pace }) : t("Snakketempo · puls under {hr}", { hr: hrCap })]);
    if (lift && !raceDay && !ev) { const sp = strengthFor(r); const k = liftDays.indexOf(i); const ses = sp.sessions.length ? sp.sessions[k % sp.sessions.length] : null; if (ses) lines.push([`${ses.name}${ses.focus ? ` · ${ses.focus}` : ""}${ses.minutes ? ` · ${t("ca. {n} min", { n: ses.minutes })}` : ""}`, ses.exercises.map((e) => e.label || e.name).join(" · ")]); }
    if (!lines.length) lines.push([t("Hvile"), t("Hviledag. Sov, spis, gå en tur.")]);
    return (
      <div className="dayform preview">
        <div className="dayform-head"><b>{DAYS[i]} {fmt(parseLocal(day))}</b> <span className="muted">{d.time ? `· ${TIME_ICON[d.time]} ${TIMES_T.find(([k]) => k === d.time)?.[1].toLowerCase()}` : ""}{d.note ? ` · ${d.note}` : ""}</span></div>
        {lines.map(([h, sub]) => <div key={h} className="preview-line"><b>{h}</b>{sub && <span className="muted">{sub}</span>}</div>)}
        <div className="dayform-row"><span className="muted">{t("Dagen kan logges, når den er nået.")}</span><button className="btn ghost" type="button" onClick={() => setDayEdit(null)}>{t("Luk")}</button></div>
      </div>
    );
  };
  const renderDayForm = (planKm) => {
    if (!dayEdit) return null;
    const day = ymd(addDays(parseLocal(dayEdit.key), dayEdit.i));
    if (day > todayStr) { const row = planRows.find((r) => r.key === dayEdit.key); return row ? renderDayPreview(row, dayEdit.i) : null; }
    return (
      <form className="dayform" onSubmit={saveDay}>
        <div className="dayform-head"><b>{DAYS[dayEdit.i]} {fmt(parseLocal(day))}</b> <span className="muted">{planKm != null ? (planKm > 0 ? t("· plan {km} km", { km: planKm }) : liftDays.includes(dayEdit.i) ? t("· plan {name}", { name: liftName(dayEdit.i) }) : t("· plan hvile")) : t("· før planen")}</span></div>
        {[...(actsByDay[day] || []), ...(otherByDay[day] || [])].map((x) => (
          <Fragment key={x.id}>
          <div className={`dayform-item ${dayEdit.replace === x.id ? "editing" : ""}`}><span>{dayEdit.replace === x.id ? `✎ ${t("rettes")}: ` : "✓ "}{x.km > 0 ? `${actKind(x.type) === "run" ? "" : `${actLabel(x)} `}${x.km} km` : actLabel(x)}{x.vert > 0 && !x.floors ? ` · ${x.vert} m+${x.incline ? ` (${x.incline} %)` : ""}` : ""}{x.min ? ` · ${x.min} min` : ""}{x.floors ? ` · ${stairClimb(x)} m+ (${floorsText(x.floors)})` : ""}{x.hr ? ` · ${t("puls")} ${x.hr}` : ""}{x.rpe ? ` · RPE ${x.rpe}` : ""} <span className="muted">· {t(x.source)}{x.treadmill && !x.incline && actKind(x.type) === "run" ? ` · ${t("løbebånd")}` : ""}</span></span>
            <span className="dayform-actions">
              {x.km > 0 && (!(x.vert > 0) || x.incline > 0) && <button type="button" className={`btn ghost ${x.treadmill && !x.incline ? "hint" : ""}`} onClick={() => setIncEdit(incEdit?.id === x.id ? null : { id: x.id, value: x.incline || "" })} title={t("Løbebånd · stigning %")}>{x.incline ? `↗ ${x.incline} %` : t("↗ Stigning")}</button>}
              <button type="button" className="btn ghost" onClick={() => removeActivity(x.id)}>{t("Slet")}</button>
            </span>
          </div>
          {isStairs(x) && dayEdit.replace !== x.id && <FloorsEdit a={x} raceVert={p.raceVert} onSave={saveFloors} />}
          {incEdit?.id === x.id && (
            <div className="incline inline">
              <div className="dayform-row">
                <label>{t("Løbebånd · stigning %")}<input type="number" step="0.5" min="0" max="25" inputMode="decimal" value={incEdit.value} onChange={(e) => setIncEdit({ ...incEdit, value: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveIncline(x.id); } }} placeholder={t("tom = udendørs/fladt")} autoFocus /></label>
                <button type="button" className="btn" onClick={() => saveIncline(x.id)}>{t("Gem")}</button>
              </div>
              {(() => { const h = hillBenefit({ km: x.km, incline: incEdit.value, raceKm: p.raceKm, raceVert: p.raceVert }); return h ? <div className="incline-note"><b>{t("{vert} m+ · svarer til {ekm} km flad indsats", { vert: h.vert, ekm: h.ekm })}</b><span className="muted">{h.raceMPerKm ? `${t("{m} m/km mod løbets {race} m/km", { m: h.mPerKm, race: h.raceMPerKm })}. ` : ""}{h.verdict}</span></div> : <div className="muted" style={{ fontSize: 13 }}>{t("Uret måler ikke stigning indendørs. Skriv båndets %, så tæller højdemetrene i ugen.")}</div>; })()}
            </div>
          )}
          </Fragment>
        ))}
        {!dayForm.type ? (
          <>
            <div className="dayform-ask">{(actsByDay[day] || []).length > 0 || (otherByDay[day] || []).length > 0 ? t("Tilføj et pas mere – hvad lavede du?") : t("Hvad lavede du?")}</div>
            <div className="quicklog">
              <input type="text" value={quick} onChange={(e) => { setQuick(e.target.value); setQuickMiss(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyQuick(quick); } }} placeholder={t("Skriv det: 8 km på 48 min, hårdt")} aria-label={t("Hurtig log")} enterKeyHint="done" />
              {speechCtor() && <button type="button" className={`btn ghost mic ${listening ? "on" : ""}`} onClick={listen} aria-label={t("Indtal turen")} aria-pressed={listening} title={t("Bruger browserens talegenkendelse")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>}
              <button type="button" className="btn ghost" onClick={() => applyQuick(quick)} disabled={!quick.trim()}>{t("Udfyld")}</button>
            </div>
            {quickMiss && <div className="muted quick-miss" role="status">{t("Det forstod jeg ikke. Skriv fx: 8 km på 48 min, eller vælg herunder.")}</div>}
            <div className="type-grid">{LOG_TYPES.map(([k, l, hint]) => <button key={k} type="button" className={`type-tile t-${k.toLowerCase()}`} onClick={() => setDayForm({ ...dayForm, type: k })}><b>{t(l)}</b><small>{t(hint)}</small></button>)}</div>
            <div className="dayform-row"><button className="btn ghost" type="button" onClick={() => setDayEdit(null)}>{t("Luk")}</button></div>
          </>
        ) : (
          <>
            <div className="type-picked">
              <span className={`type-tile on t-${dayForm.type.toLowerCase()}`}><b>{LOG_TYPES.some(([k]) => k === dayForm.type) ? t(LOG_TYPES.find(([k]) => k === dayForm.type)[1]) : isStairs(dayForm) ? xLabel(dayForm.type) : t("Andet")}</b></span>
              <button type="button" className="linkbtn" onClick={() => setDayForm({ ...dayForm, type: null })}>{t("Skift")}</button>
            </div>
            <div className="dayform-row">
              {(dayForm.type === "Run" || dayForm.type === "Walk") && <label>Km<input type="number" step="0.1" min="0.1" required={dayForm.type === "Run"} inputMode="decimal" value={dayForm.km} onChange={(e) => setDayForm({ ...dayForm, km: e.target.value })} autoFocus /></label>}
              <label>{t("Minutter")}<input type="number" min="1" inputMode="numeric" required={dayForm.type !== "Run"} value={dayForm.min} onChange={(e) => setDayForm({ ...dayForm, min: e.target.value })} autoFocus={dayForm.type !== "Run" && dayForm.type !== "Walk"} /></label>
              <label>RPE 1–10<input type="number" min="1" max="10" inputMode="numeric" value={dayForm.rpe} onChange={(e) => setDayForm({ ...dayForm, rpe: e.target.value })} placeholder={dayForm.type === "Run" ? t("valgfri") : t("fx 7")} /></label>
            </div>
            {isStairs(dayForm) && <div className="incline"><label>{t("Etager")}<input type="number" min="1" max={MAX_FLOORS} step="1" inputMode="numeric" value={dayForm.floors} onChange={(e) => setDayForm({ ...dayForm, floors: e.target.value })} placeholder={t("valgfri")} /></label></div>}
            {dayForm.type === "Run" && (
              <div className="incline">
                <label>{t("Løbebånd · stigning %")}<input type="number" step="0.5" min="0" max="25" inputMode="decimal" value={dayForm.incline} onChange={(e) => setDayForm({ ...dayForm, incline: e.target.value })} placeholder={t("tom = udendørs/fladt")} /></label>
                {(() => { const h = hillBenefit({ km: dayForm.km, incline: dayForm.incline, raceKm: p.raceKm, raceVert: p.raceVert }); return h ? <div className="incline-note"><b>{t("{vert} m+ · svarer til {ekm} km flad indsats", { vert: h.vert, ekm: h.ekm })}</b><span className="muted">{h.raceMPerKm ? `${t("{m} m/km mod løbets {race} m/km", { m: h.mPerKm, race: h.raceMPerKm })}. ` : ""}{h.verdict}</span></div> : null; })()}
              </div>
            )}
            {dayForm.type === "Walk" && <div className="muted" style={{ marginBottom: 8 }}>{p.includeHikes ? t('Tæller som km i ugen.') : t("Tæller som tid på benene, ikke som løbe-km.")}</div>}
            <div className="dayform-row">
              <button className="btn" type="submit">{dayEdit.replace ? t("Gem rettelse") : dayForm.type === "Run" ? t("Gem tur") : t("Gem {type}", { type: xLabel(dayForm.type).toLowerCase() })}</button>
              <button className="btn ghost" type="button" onClick={() => setDayEdit(null)}>{t("Luk")}</button>
            </div>
          </>
        )}
        {dayMsg && <div className={`advice ${dayMsg.warn ? "warn" : ""}`}>{dayMsg.text}</div>}
      </form>
    );
  };
  // Day-by-day strip for one week: plan on top, what was actually run below. Tap a day to log or edit.
  const renderDayGrid = (r) => {
    const km = dayKmFor(r.key);
    return (
      <div className="daygrid">
        {DAYS.map((n, i) => {
          const planKm = r.pre ? null : r.days[i];
          const ok = planKm != null && planKm > 0 && km[i] >= planKm * 0.9;
          const other = otherByDay[ymd(addDays(parseLocal(r.key), i))] || [];
          return (
            <div key={n} role="button" tabIndex={0} className={`${km[i] > 0 ? (ok || planKm === null || !planKm ? "done" : "part") : other.length ? "done" : ""} ${isEditing(r.key, i) ? "edit" : ""}`}
              onClick={() => openDay(r.key, i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDay(r.key, i); } }} title={other.length ? otherText(other) : tapTitle(r.key, i)}>
              <small>{n}</small>
              <b>{km[i] > 0 ? km[i] : other.length ? "✓" : "–"}{km[i] > 0 && (actsByDay[ymd(addDays(parseLocal(r.key), i))] || []).some((x) => x.vert > 0) ? <i className="vert">↗</i> : null}</b>
              <small className={r.events?.[i] ? "event" : other.length || (liftDays.includes(i) && !r.pre) ? "lift" : "muted"}>{r.events?.[i] && !(km[i] > 0) && !other.length ? `★ ${r.events[i].name}` : other.length ? `${km[i] > 0 ? "✓ " : ""}${xLabel(other[0].type).toLowerCase()}` : planKm != null ? (planKm ? (liftDays.includes(i) && !r.isRace ? t("plan {km} + S", { km: planKm }) : t("plan {km}", { km: planKm })) : liftDays.includes(i) && !r.isRace ? liftName(i).charAt(0).toLowerCase() + liftName(i).slice(1) : t("hvile")) : "\u00a0"}</small>
            </div>
          );
        })}
      </div>
    );
  };
  const setHikes = (v) => { setP({ ...p, includeHikes: v }); applyActivities(acts, v); };
  const clearImports = () => { if (!confirm(t("Fjern alle importerede aktiviteter? Tal du selv har skrevet, bliver stående."))) return; applyActivities({}, p.includeHikes); saveActs({}); setImportMsg(null); };
  const nActs = Object.keys(acts).length;
  const recentAvg = useMemo(() => {
    const weeks = weeklyTotals(acts, { includeHikes: p.includeHikes, maxHR, restHR: p.restHR });
    const keys = [1, 2, 3, 4].map((w) => ymd(addDays(thisMonday(), -7 * w))).filter((k) => weeks[k]);
    return keys.length ? Math.round(keys.reduce((a, k) => a + weeks[k].km, 0) / keys.length) : null;
  }, [acts, p.includeHikes, maxHR]);
  const curLog = log[curBase.key] || {};

  /* ---- load & ACWR ----
     Chronic load is the mean of the 4 previous calendar weeks. Weeks before the plan start count too (typed in or
     imported from Strava/Garmin); a missing pre-plan week falls back to "Km/uge nu" × RPE 5 so week 1 gets a real ratio. */
  // Week load = km × RPE for the runs, plus other sessions at half weight: minutes × RPE ÷ 12 (an hour of HIIT at
  // RPE 8 counts like an 8 km run at RPE 5). Strength and HIIT tire the body, but not the running tissues as much.
  // A week with km but no RPE (imported runs without heart rate) is estimated at RPE 5 and marked as an estimate.
  // Climb counts in the load: a week's effort km (km + vertical metres / 100) × RPE when the runs carry elevation.
  // "56 km-effort" beside a week's km (import.js weekEffort): only when the week has climb, so a flat week reads as before.
  const effTag = (l, sep = "") => { const e = weekEffort(l); return e != null && Math.round(e) !== Math.round(+l.km) ? <small className="eff" title={t("100 højdemeter ≈ 1 km fladt")}>{sep}{t("{n} km-effort", { n: Math.round(e) })}</small> : null; };
  // effort km = km + climb/100, computed from the km shown (a km typed over the watch's must not keep its old ekm)
  const loadOf = (l) => { if (!l) return null; const eff = l.km ? +l.km + (+l.vert > 0 ? +l.vert / 100 : Math.max(0, (+l.ekm || 0) - +l.km)) : 0; const run = eff * (l.rpe || 5); const x = l.xload ? l.xload / 12 : 0; return run || x ? Math.round(run + x) : null; };
  const baseline = (+p.currentKm || 0) * 5;
  // The first week with any load in the log: from there on (inside the plan) a week with nothing logged is a week
  // without training, and it counts as 0 in the chronic load. Skipping it made the chronic load too high after a sick
  // or lost week, so the jump back read as green (40, 40, –, 50 km gave 1.25 instead of 1.67).
  const firstLoadKey = useMemo(() => Object.keys(log).filter((k) => loadOf(log[k]) != null).sort()[0] || null, [log]); // eslint-disable-line react-hooks/exhaustive-deps
  const acwrFor = (key) => {
    const own = loadOf(log[key]);
    if (own == null) return null;
    const d = parseLocal(key); const prev = []; let est = false;
    for (let k = 1; k <= 4; k++) {
      const pk = ymd(addDays(d, -7 * k)); const l = log[pk]; const v = loadOf(l);
      if (v != null) { prev.push(v); if (l.rpeAuto || (l.km && !l.rpe)) est = true; }
      else if (pk < planStartKey && baseline) { prev.push(baseline); est = true; }
      else if (pk >= planStartKey && firstLoadKey && pk >= firstLoadKey) prev.push(0);
    }
    const ownEst = !!(log[key]?.rpeAuto || (log[key]?.km && !log[key]?.rpe));
    const chronic = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 0;
    return chronic > 0 ? { v: own / chronic, est: est || ownEst } : null;
  };
  const nPre = useMemo(() => {
    const keys = [...Object.keys(log).filter((k) => log[k]?.km), ...Object.values(acts).map((x) => ymd(mondayOf(parseLocal(x.day))))].filter((k) => k < planStartKey);
    const earliest = keys.length ? keys.reduce((a, b) => (a < b ? a : b)) : null;
    const back = earliest ? Math.round((startD - parseLocal(earliest)) / 86400000 / 7) : 0;
    return Math.min(30, Math.max(4, back));
  }, [log, acts, planStartKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const preRows = Array.from({ length: nPre }, (_, j) => nPre - j).map((k) => { const d = addDays(startD, -7 * k); return { i: -k, key: ymd(d), wkStart: d, iso: isoWeek(d), pre: true }; });
  const preLogged = preRows.filter((r) => loadOf(log[r.key]) != null).length;
  const loads = plan.rows.map((r) => loadOf(log[r.key]));
  const acwr = plan.rows.map((r) => acwrFor(r.key));
  const cls = (v) => (v == null ? "l" : v > 1.5 ? "r" : v > 1.3 ? "a" : v < 0.8 ? "l" : "g");
  // One cell of the week log (km, RPE, resting HR, weight, sleep). The week in progress is typed on I dag → Ugen, so the
  // table shows it read-only; typing anywhere clears the "from the watch / report" flag.
  // The week's RPE as its runs give it (each run's typed RPE, else one from its heart rate), km-weighted. A number typed
  // in the week's RPE field overrides it for the load and ACWR – easy to mistake for one run's RPE ("2, it felt easy"),
  // which makes a week with a tempo and a 26 km long run count as very light. So: the runs' value shows as the field's
  // placeholder, clearing the field goes back to it, and a typed value 3+ away from it (heart-rate RPE is rough) gets a note with "Brug {n}".
  const autoRpe = useMemo(() => { const w = weeklyTotals(acts, { includeHikes: p.includeHikes, maxHR, restHR: p.restHR }); return Object.fromEntries(Object.entries(w).filter(([, v]) => v.rpe).map(([k, v]) => [k, v.rpe])); }, [acts, p.includeHikes, maxHR]);
  const rpeOff = (key) => { const l = log[key]; const a = autoRpe[key]; return l && l.rpe !== "" && l.rpe != null && !l.rpeAuto && a && Math.abs(+l.rpe - a) >= 3 ? { typed: +l.rpe, auto: a } : null; };
  const applyRunsRpe = (key) => { const l = log[key] || {}; const a = autoRpe[key]; saveLog({ ...log, [key]: { ...l, rpe: a ?? "", rpeAuto: a != null } }); };
  const rpeNote = (key) => { const o = rpeOff(key); return o ? (
    <div className="advice amber rpe-off">
      <span>{t("Ugens RPE er sat til {typed}, men dine ture siger cirka {auto}. Ugens belastning og ACWR regnes med {typed}.", o)}</span>
      <button type="button" className="btn small" onClick={() => applyRunsRpe(key)}>{t("Brug {n}", { n: o.auto })}</button>
    </div>) : null; };
  // The week's resting HR and sleep are the week's average; today's own value from the watch sits under the field when
  // it differs, so "52" next to Garmin's "51 today" reads as what it is.
  const todayVal = (k) => { const v = p.wellness?.[todayStr]?.[k]; const w = log[cur.key]?.[k]; if (!(v > 0) || w === "" || w == null || +w === v) return null; return <small className="today-val">{t("i dag {n}", { n: String(Math.round(v * 10) / 10) })}</small>; };
  const logCell = (key, k, readOnly = false) => {
    const l = log[key] || {};
    const tag = ((k === "km" && l.auto) || (k !== "km" && l[`${k}Auto`])) ? <i className="tag" aria-label={t("importeret")}>⌚</i> : null;
    if (readOnly) return <span className="cellval muted" title={t("Skrives på I dag")}>{l[k] == null || l[k] === "" ? "–" : l[k]}{tag}</span>;
    return (
      <span className="cellwrap">
        <input type="number" aria-label={`${LOG_FIELD[k] ? t(LOG_FIELD[k]) : k} · ${fmt(parseLocal(key))}`} inputMode={k === "km" || k === "sleep" || k === "wt" ? "decimal" : "numeric"} min={k === "rpe" ? 1 : 0} max={k === "rpe" ? 10 : undefined} step={k === "km" || k === "sleep" ? 0.1 : 1} value={l[k] ?? ""} placeholder={k === "rpe" && autoRpe[key] != null ? String(autoRpe[key]) : undefined} title={k === "km" && l.auto ? t("Fra dit ur ({n} ture)", { n: l.n }) : k === "rpe" && l.rpeAuto ? t("Gættet ud fra puls – ret gerne") : l[`${k}Auto`] ? (k === "hr" || k === "sleep" || k === "hrv" ? t("Ugens snit fra dit ur") : t("Fra dit ur")) : undefined}
          onChange={(e) => (k === "rpe" && e.target.value === "" ? applyRunsRpe(key) // empty = the runs' RPE again
            : saveLog({ ...log, [key]: { ...l, [k]: e.target.value === "" ? "" : +e.target.value, ...(k === "rpe" ? { rpeAuto: false } : {}), ...(k === "km" ? { auto: false } : { [`${k}Auto`]: false }) } }))} />
        {tag}
      </span>
    );
  };

  /* ---- trænerråd: principle 2, the advice overrides the plan for the week in progress ----
     Triggers: ACWR > 1.5 (last completed week, or this week so far), ran > 1.4 × last week's plan, or resting HR
     ≥ normal + 7 (the newest weekly value: this week's if typed, else last week's). The days already behind us stay
     as they were; what is left of the week becomes 75 % of its plan (60 % on the resting-HR trigger), never more than
     last week's plan × the same factor minus what is already run this week. The hard session and the back-to-back
     run go, the long run stays at most half of what is left, the easy days share the rest (3 km or more). Resting HR ≥ normal + 4 gives a yellow note only. Nothing is written to the log. */
  const [showOriginal, setShowOriginal] = useState(false);
  const lastKey = ymd(addDays(parseLocal(curBase.key), -7));
  const lastRow = plan.rows.find((r) => r.key === lastKey) || null;
  const lastLog = log[lastKey] || null;
  const lastA = acwrFor(lastKey)?.v ?? null;
  const curA = acwrFor(curBase.key)?.v ?? null;
  const overKm = !!(lastLog?.km && lastRow && lastLog.km > 1.4 * lastRow.km);
  const hrNow = +(log[curBase.key]?.hr || lastLog?.hr || 0) || null;
  // Judged against the MEASURED normal before this week (Garmin days, else the log), not the profile value, which also
  // sets the zones and may be kept low on purpose. Otherwise a normal week reads as "+4" and +7 would cut the week.
  const rhrBase = useMemo(() => restingBaseline({ wellness: p.wellness, log, profileRest: p.restHR, beforeKey: curBase.key }), [p.wellness, log, p.restHR, curBase.key]);
  const restNormal = rhrBase?.normal ?? null;
  const hrHigh = !!(hrNow && restNormal && hrNow >= restNormal + 7);
  const hrWatch = !!(hrNow && restNormal && !hrHigh && hrNow >= restNormal + 4);
  // Dagsform (readiness.js): today's watch values against the runner's own normal; only with daily values from the watch.
  const dagsform = useMemo(() => readinessFor({ wellness: p.wellness, today: todayStr, yesterday: ymd(addDays(parseLocal(todayStr), -1)), acwr: lastA }), [p.wellness, todayStr, lastA]);
  const liftProps = (p.gear || "gym") === "none" ? {} : { lifts: p.lifts, day: todayStr, onLift: setLift };
  const todayIdx = curBase.key === todayKey ? (new Date().getDay() + 6) % 7 : 0;
  // A recovery week after a long event is already cut (by the coach, or by the app at 60 %). The event's load makes
  // ACWR high on purpose, so only resting HR ≥ normal + 7 cuts such a week further – never ACWR or km a second time.
  const recWeek = !!curBase.recovery;
  const loadHigh = (lastA != null && lastA > 1.5) || (curA != null && curA > 1.5) || overKm;
  const trigger = !!(curBase.km > 0 && !curBase.isRace && ((loadHigh && !recWeek) || hrHigh));
  const acwrRow = useMemo(() => {
    if (!trigger) return null;
    const f = hrHigh ? 0.6 : 0.75;
    // A trigger that already held on Monday (last week's ACWR or km) cuts the whole week from Monday, so a day the
    // runner skips is not moved onto the days after it. A trigger that appears during the week (this week's ACWR,
    // resting HR) cuts from today; the days before it stay as planned and what was run counts against the cap.
    // A trigger during the week: today counts as done once today has a run, and the days behind keep what was RUN
    // (not what was planned), so the week's total is real km plus what is left.
    const midWeek = !((lastA != null && lastA > 1.5) || overKm);
    const from = midWeek ? todayIdx + (dayKm[todayIdx] > 0 ? 1 : 0) : 0;
    const ranSoFar = dayKm.slice(0, from).reduce((a, b) => a + b, 0);
    const cap = lastRow && !recWeek ? Math.round(lastRow.km * f) : null;
    const b2b = curBase.sun > 0 && curBase.longDay != null ? (curBase.longDay + 1) % 7 : -1;
    const ev = curBase.events || {};
    /* The week is taken down to the cap (last week's plan × 0.75, or × 0.6 on the resting-HR trigger) – not further.
       The back-to-back run goes; the long run stays but is at most half of what is left; the rest is spread over the
       planned easy days (at most 1.6 × their plan, never under 3 km). The day after last week's long run or
       back-to-back (Monday after a Sunday) is the lightest: at most its plan × f, never more. Earlier the 4 km floor
       dropped every short day and a 61 km week ended at 28 km (ACWR from 1.6 to 0.6: a crash, not a balance). */
    const open = [0, 1, 2, 3, 4, 5, 6].filter((i) => i >= from && !ev[i] && i !== b2b && curBase.days[i] > 0);
    // what is left of the week's plan (the back-to-back run included) × f, and never above the cap
    const planned = [0, 1, 2, 3, 4, 5, 6].filter((i) => i >= from && !ev[i]).reduce((a, i) => a + curBase.days[i], 0);
    const left = Math.max(0, Math.round(cap != null ? Math.min(cap - ranSoFar, planned * f) : planned * f));
    let days = curBase.days.map((v, i) => (ev[i] ? v : i < from ? (midWeek ? dayKm[i] || 0 : v) : 0));
    const ld = curBase.longDay != null && open.includes(curBase.longDay) ? curBase.longDay : null;
    const long = ld != null ? Math.min(curBase.days[ld], Math.round(left * (open.length > 1 ? 0.5 : 1))) : 0;
    if (ld != null) days[ld] = long;
    const lastBig = lastRow?.longDay != null ? (lastRow.longDay + (lastRow.sun > 0 ? 1 : 0)) % 7 : null;
    const tired = lastBig === 6 ? 0 : -1; // last week ended with its long run or back-to-back on Sunday: Monday is tired
    const easy = open.filter((i) => i !== ld);
    const max = (i) => Math.round(curBase.days[i] * (i === tired ? f : 1.6));
    let rest = left - long;
    const easyPlan = easy.reduce((a, i) => a + curBase.days[i], 0);
    for (const i of easy) days[i] = Math.min(max(i), easyPlan ? Math.round(((left - long) * curBase.days[i]) / easyPlan) : 0);
    rest -= easy.reduce((a, i) => a + days[i], 0);
    for (let pass = 0; pass < 3 && rest > 0; pass++) { // what a capped day could not take goes to the others with room
      for (const i of easy) { if (rest <= 0) break; const add = Math.min(rest, max(i) - days[i]); if (add > 0) { days[i] += add; rest -= add; } }
    }
    for (const i of easy) if (days[i] > 0 && days[i] < 3) { rest += days[i]; days[i] = 0; }
    if (rest > 0 && ld != null) { const add = Math.min(rest, curBase.days[ld] - days[ld]); days[ld] += add; rest -= add; }
    if (rest < 0) { const big = [...easy].sort((a, b) => days[b] - days[a])[0] ?? ld; if (big != null) days[big] = Math.max(0, days[big] + rest); } // rounding went over: back to the cap
    const km = days.reduce((x, y) => x + y, 0);
    const reason = hrHigh ? t("hvilepuls {hr}", { hr: hrNow }) : curA != null && curA > 1.5 ? t("ACWR {v} denne uge", { v: dec2(curA) }) : lastA != null && lastA > 1.5 ? `ACWR ${dec2(lastA)}` : t("{km} km mod {plan} planlagt", { km: lastLog.km, plan: lastRow.km });
    return { ...curBase, days, km, target: curBase.km, lng: ev[curBase.longDay] ? 0 : days[curBase.longDay ?? 5] || 0, sun: 0, quality: "Rolig – ingen hård session", qDay: null,
      adjusted: { kind: "acwr", label: t("Justeret af trænerråd ({reason})", { reason }), cap: cap ?? km, reason, acwr: curA != null && curA > 1.5 ? curA : lastA, original: curBase.days, originalKm: curBase.km, originalQuality: curBase.quality, from } };
  }, [trigger, recWeek, lastRow?.km, hrHigh, hrNow, lastA, curA, curBase, todayIdx, dayKm.join(","), lastLog?.km]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Progression cap (progression.js): the week may be at most 25 % above what was actually RUN last week – a guard
     that looks forward, where the ACWR rule above only reacts once the spike is in the log. Running km only (walks and
     hikes counted as km by the "Tæl vandring og gang med" switch are taken out again). A missed week falls back to
     the average of the last three weeks; weeks before the first logged run do not count, so a new user is never cut.
     The whole week is adjusted from Monday; the hard session, event days and the race week stay as planned. */
  const prog = useMemo(() => {
    const hikes = {};
    if (p.includeHikes) for (const a of Object.values(acts)) if (kind(a.type) === "hike" && a.km > 0) { const k = ymd(mondayOf(parseLocal(a.day))); hikes[k] = (hikes[k] || 0) + a.km; }
    // km-effort of the week's runs: the km shown minus hikes counted as km, plus the climb on runs / 100. A hilly week
    // counts as the load it was, so it allows a bigger next week than its plain km would.
    const runKm = (key) => Math.max(0, Math.round(((weekEffort(log[key]) || 0) - (hikes[key] || 0)) * 10) / 10);
    const hilly = (key) => +log[key]?.km > 0 && Math.round(weekEffort(log[key])) !== Math.round(+log[key].km);
    const first = Object.keys(log).filter((k) => +log[k]?.km > 0).sort()[0];
    if (!first) return null;
    const weeksBack = [1, 2, 3].map((n) => ymd(addDays(parseLocal(curBase.key), -7 * n))).filter((k) => k >= first);
    if (!weeksBack.length || weeksBack[0] !== lastKey) return null;
    const c = progressionCap({ planKm: curBase.km, lastActual: runKm(lastKey), recent: weeksBack.map(runKm), isRace: curBase.isRace });
    if (!c) return null;
    const ev = curBase.events || {};
    const b2b = curBase.sun > 0 && curBase.longDay != null ? (curBase.longDay + 1) % 7 : null;
    const sc = scaleWeek({ days: curBase.days, longDay: curBase.longDay, b2bDay: b2b, qDay: curBase.qDay != null && curBase.days[curBase.qDay] > 0 ? curBase.qDay : null, fixed: Object.keys(ev).map(Number), cap: c.cap });
    return sc.km < curBase.km ? { ...c, days: sc.days, km: sc.km, b2b, hilly: c.basis === "avg3" ? weeksBack.some(hilly) : hilly(lastKey) } : null;
  }, [acts, log, p.includeHikes, curBase, lastKey]);
  const progRow = useMemo(() => {
    if (!prog) return null;
    const dec = (n) => String(n).replace(".", getLang() === "da" ? "," : ".");
    const amount = `${dec(prog.basis === "avg3" ? prog.avg : prog.lastActual)} ${prog.hilly ? "km-effort" : "km"}`;
    const reason = prog.basis === "avg3" ? t("+25 %-loft (snit af 3 uger {amount})", { amount }) : t("+25 %-loft (sidste uge {amount})", { amount });
    const ev = curBase.events || {};
    return { ...curBase, days: prog.days, km: prog.km, target: curBase.km, lng: ev[curBase.longDay] ? curBase.lng : prog.days[curBase.longDay ?? 5] || 0, sun: prog.b2b != null ? prog.days[prog.b2b] : 0,
      adjusted: { kind: "progression", label: t("Justeret: {reason}", { reason }), amount, cap: prog.cap, basis: prog.basis, lastActual: prog.lastActual, avg: prog.avg, reason, original: curBase.days, originalKm: curBase.km, originalQuality: curBase.quality, from: 0 } };
  }, [prog, curBase]);
  // Both rules at once: the lower week wins.
  const adjBase = acwrRow && progRow ? (progRow.km < acwrRow.km ? progRow : acwrRow) : acwrRow || progRow;
  // Syg (sick.js): while ill the plan rests, then a gentle return. It works on top of the other adjustments and wins.
  const sickSt = sickState(p.sick, todayStr);
  const sickRow = useMemo(() => {
    if (!sickSt) return null;
    const r = applySick(adjBase || curBase, sickSt, curBase.key);
    if (!r) return null;
    const label = sickSt.phase === "sick" ? t("Syg siden {date}", { date: fmt(parseLocal(sickSt.from)) }) : t("Tilbage efter sygdom: dag {d} af {n}", { d: sickSt.day, n: sickSt.len });
    return { ...r, adjusted: { kind: "sick", label, reason: label, original: curBase.days, originalKm: curBase.km, originalQuality: curBase.quality, from: 0 } };
  }, [JSON.stringify(sickSt), adjBase, curBase]); // eslint-disable-line react-hooks/exhaustive-deps
  const adjRow = sickRow || adjBase;
  const startSick = () => setP((prev) => ({ ...prev, sick: { from: ymd(new Date()) } }));
  const endSick = () => setP((prev) => ({ ...prev, sick: { ...(prev.sick || {}), to: ymd(new Date()) } }));
  const clearSick = () => setP((prev) => { const { sick: _s, ...rest } = prev; return rest; });
  const cur = adjRow && !showOriginal ? adjRow : curBase;
  // The progression cap is kept in the log for the week (log[week].adjusted, reason "progression") so the history, the
  // other device and the AI coach see why the week was lower; it is removed again when the cap no longer applies.
  useEffect(() => {
    if (!ready) return;
    const l = logRef.current || {}; const has = l[curBase.key]?.adjusted?.reason === "progression" ? l[curBase.key].adjusted : null;
    const want = adjBase?.adjusted.kind === "progression" ? { reason: "progression", cap: adjBase.adjusted.cap, basis: adjBase.adjusted.basis, lastKm: adjBase.adjusted.lastActual, originalKm: curBase.km, km: adjBase.km } : null;
    if (JSON.stringify(has) === JSON.stringify(want)) return;
    const week = { ...(l[curBase.key] || {}) }; if (want) week.adjusted = want; else delete week.adjusted;
    const next = { ...l }; if (Object.keys(week).length) next[curBase.key] = week; else delete next[curBase.key];
    saveLog(next);
  }, [ready, curBase.key, curBase.km, adjBase?.km, adjBase?.adjusted.kind, adjBase?.adjusted.cap]); // eslint-disable-line react-hooks/exhaustive-deps
  // Strength this week: the coach's fixed sessions, or the app's program dosed by phase, body goal and equipment.
  // One generator for every week: the week number rotates the exercises. On the coach plan the sessions are the trail
  // pair (A legs, B back + core) and keep the coach's day letters (B Tuesday, A Wednesday) via coachOrder().
  // Hybrid: a leg session is kept off the day before the long run or the hard session, and off the long-run day.
  const legGuard = (r) => liftDays.map((d) => { const next = (d + 1) % 7; return d === r.longDay || next === r.longDay || (r.qDay != null && next === r.qDay); });
  const genStrength = (r) => buildStrength({ body: p.body, gear: p.gear || (plan.coach ? "gym" : "home"), phase: r.phase, deload: r.deload, isRace: r.isRace, count: plan.coach ? 2 : liftDays.length, week: r.i, focus: plan.coach ? "trail" : "default", style: hybrid ? "hybrid" : "ultra", guard: hybrid ? legGuard(r) : [] });
  const coachOrder = (gen) => { const st = CP.strength; const byKey = Object.fromEntries(gen.sessions.map((x) => [x.key, x])); return { ...gen, sessions: liftDays.map((d, i) => st.byDay[d] || st.sessions[i]).filter(Boolean).map((x) => byKey[x.key] || gen.sessions[0]).filter(Boolean) }; };
  const strengthPlan = useMemo(() => {
    if (plan.coach) {
      // The coach's sessions in the order of the lift days, so sessionFor(day) finds the session named for that day.
      // The coach's days and letters stay (B Tuesday, A Wednesday); the exercises rotate week by week and lean on legs,
      // hips, core and back for a mountain ultra. The coach's ankle routine and rule stay as written.
      const st = CP.strength; const coachLabel = (e) => (getLang() === "da" ? coachLabelDa(e) : e);
      return { ...coachOrder(genStrength(cur)), daily: st.daily.map(coachLabel), note: t("Trænerens dage. Øvelserne skifter uge for uge: ben, hofte, core og ryg til Bornholm."), rule: st.rule ? t(st.rule) : "" };
    }
    return genStrength(cur);
  }, [plan.coach, CP, p.body, p.gear, cur.phase, cur.deload, cur.isRace, cur.i, cur.longDay, cur.qDay, liftDays.join(), hybrid]); // eslint-disable-line react-hooks/exhaustive-deps
  // Strength for any plan week: the coach's fixed sessions, or the app's program dosed for that week's phase.
  const strengthFor = (r) => (r.key === cur.key ? strengthPlan : plan.coach ? coachOrder(genStrength(r)) : genStrength(r));
  // Today's strength session from the plan, ready to start under Træning with its sets (the kilos from last time).
  const plannedFrom = (s) => (s ? { id: `plan-${s.key || s.name}`, plan: true, sport: "strength", name: s.name, ex: s.exercises.map((e) => { const id = e.id || e.name; const m = /(\d+)\s*×\s*(\d+)?/.exec(e.label || ""); const n = Math.min(10, Math.max(1, +e.sets || +m?.[1] || 3)); const reps = String(parseInt(e.reps ?? m?.[2] ?? "", 10) || ""); const kg = liftInfo(foldAlias(p.lifts, id, e.name), id, todayStr); const w = kg.next ?? kg.last?.[1]; return { n: e.name, id, s: Array.from({ length: n }, () => [w ? fmtKg(w) : "", reps]) }; }) } : null);
  const sessionFor = (ti) => { const k = liftDays.indexOf(ti); if (k < 0 || !strengthPlan.sessions.length) return null; return strengthPlan.sessions[k % strengthPlan.sessions.length]; };
  const plannedLift = sickSt?.phase === "sick" || !liftDays.includes(todayIdx) || todayStr < plan.rows[0].key ? null : plannedFrom(sessionFor(todayIdx));
  /* Today's strength suggestion (suggest.js): the plan's days around today, what the plan trains on each weekday, and
     the rules' answer. It only proposes; the plan's weeks are never changed by it. */
  const planDay = (off) => { const d = addDays(parseLocal(todayStr), off); const key = ymd(mondayOf(d)), i = (d.getDay() + 6) % 7; const r = key === cur.key ? cur : plan.rows.find((x) => x.key === key); if (!r) return null; const km = r.days[i] || 0; return { km, long: km > 0 && i === r.longDay, hard: km > 0 && i === r.qDay, event: !!r.events?.[i], race: !!r.isRace && i === r.longDay }; };
  const liftFrame = frame({ dagsform, raceWeek: !!cur.isRace && curBase.key === todayKey, eventIn: nextEvent?.days ?? null, sick: sickSt, day: { yesterday: planDay(-1), today: planDay(0), tomorrow: planDay(1) }, acts, lifts: p.lifts, today: todayStr, phase: cur.phase, deload: cur.deload, heavy: hybrid, body: p.body, planned: plannedLift, weekPlan: strengthPlan.sessions.length ? liftDays.length : 0,
    focusByDay: Object.fromEntries(liftDays.map((d) => { const g = new Set((sessionFor(d)?.exercises || []).map((e) => groupOfExercise(e.id || e.name)).filter(Boolean)); return [d, g.has("legs") && g.has("upper") ? "full" : g.has("legs") ? "legs" : g.has("upper") ? "upper" : g.has("back") ? "back" : null]; })) });
  const [trainAt, setTrainAt] = useState(null); // "lift": Træning opens on the strength screen
  // Form against age and sex norms: measured VO2 max from the log when there is one, else estimated from heart rates.
  const latestVo2 = (() => { const keys = Object.keys(log).filter((k) => log[k]?.vo2 > 0).sort(); return keys.length ? +log[keys[keys.length - 1]].vo2 : null; })();
  // VO2 max typed from the watch (Indstillinger → Dig): kept in this week's log like the value from Garmin's report, so the
  // newest number wins wherever it came from. The field keeps its own text while typing ("4" is not a VO2 max yet).
  const [vo2Text, setVo2Text] = useState(null);
  const setVo2 = (raw) => {
    setVo2Text(raw);
    const v = Math.round(+String(raw).replace(",", ".") * 10) / 10;
    const week = { ...(logRef.current?.[curBase.key] || {}) };
    if (raw.trim() === "") { if (!("vo2" in week)) return; delete week.vo2; delete week.vo2Auto; }
    else if (v >= 20 && v <= 90) { if (week.vo2 === v) return; week.vo2 = v; delete week.vo2Auto; }
    else return;
    const next = { ...logRef.current }; if (Object.keys(week).length) next[curBase.key] = week; else delete next[curBase.key];
    saveLog(next);
  };
  const fitness = useMemo(() => fitnessReport({ age: p.age, sex: p.sex, restHR: p.restHR, maxHR, vo2: latestVo2 }), [p.age, p.sex, p.restHR, maxHR, latestVo2]);
  // Streak: weeks in a row with logged training (runs or other sessions), counting back from the last completed
  // week; the current week joins once it has something logged.
  const streak = useMemo(() => {
    const trained = (k) => (log[k]?.km > 0) || (log[k]?.xn > 0);
    const done = plan.rows.filter((r) => r.key < cur.key);
    let n = 0;
    for (let k = done.length - 1; k >= 0; k--) { if (trained(done[k].key)) n++; else break; }
    return trained(cur.key) ? n + 1 : n;
  }, [plan.rows, cur.key, log]);
  const [shareMsg, setShareMsg] = useState(null);
  const doShareWeek = async () => {
    const days = DAYS.map((_, i) => { const day = ymd(addDays(parseLocal(cur.key), i)); const other = otherByDay[day] || []; return { km: dayKmFor(cur.key)[i], plan: cur.days[i] || 0, lift: liftDays.includes(i), other: other.length ? xLabel(other[0].type) : null }; });
    const ti = (new Date().getDay() + 6) % 7; const v = cur.days[ti] || 0;
    try {
      const { shareWeek } = await import("./share.js");
      const r = await shareWeek({ week: { i: cur.i, n: plan.weeks, deload: cur.deload }, days, ran: (log[cur.key]?.km || 0), plan: cur.km, phase: cur.phaseLabel || cur.phase, streak, acwr: acwrFor(cur.key)?.v ?? null, other: log[cur.key]?.xn || 0, race: p.raceName, raceMeta: `${p.raceKm} km · ${p.raceVert || 0} m+ · ${p.raceDate ? new Date(p.raceDate).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }) : ""}`, daysToRace: p.raceDate ? daysToRace : null, quote: quoteFor({ type: v > 0 ? (ti === cur.longDay ? "long" : ti === cur.qDay ? "hard" : "easy") : liftDays.includes(ti) ? "lift" : "rest", phase: cur.phase, deload: cur.deload }) });
      setShareMsg(r === "shared" ? t("Delt.") : r === "saved" ? t("Billedet er gemt som PNG. Del det, hvor du vil.") : null);
    } catch (e) { setShareMsg(t("Kunne ikke lave billedet: {msg}", { msg: e.message })); }
    setTimeout(() => setShareMsg(null), 4000);
  };
  // Last week in one line, shown on I dag in the first days of a new week.
  const lastWeek = useMemo(() => {
    const prev = plan.rows.find((r) => r.key === ymd(addDays(parseLocal(cur.key), -7)));
    if (!prev) return null;
    const l = log[prev.key] || {}; const a = acwrFor(prev.key);
    if (!(l.km > 0) && !(l.xn > 0)) return null;
    const pct = prev.km ? Math.round(((l.km || 0) / prev.km) * 100) : null;
    const verdict = pct == null ? "" : a?.v > 1.5 ? t("Belastningen steg for hurtigt – ugen her tages ned.") : pct >= 85 && pct <= 120 ? t("Lige på planen.") : pct > 120 ? t("Over planen – planens tal er et loft.") : pct >= 60 ? t("Lidt under planen, det er fint.") : t("Langt under planen – passer dagene?");
    return { i: prev.i, km: l.km || 0, plan: prev.km, pct, acwr: a?.v ?? null, xn: l.xn || 0, xmin: l.xmin || 0, sleep: l.sleep, verdict };
  }, [plan.rows, cur.key, log]); // eslint-disable-line react-hooks/exhaustive-deps
  // Yesterday had plan km, no run, no event (same week, not Monday): I dag says so, and the coach gets a question for it.
  const missedYesterday = (() => { const ti = (new Date().getDay() + 6) % 7; if (ti === 0 || beforePlan || todayStr === p.raceDate || cur.events?.[ti]) return null; /* not on race day or an event day: that morning is about the race */ const y = ti - 1; const yKm = cur.days[y] || 0; if (!(yKm > 0) || dayKm[y] > 0 || cur.events?.[y] || (adjRow && !adjRow.adjusted.original[y])) return null; return { km: yKm, other: otherByDay[ymd(addDays(parseLocal(cur.key), y))] || [] }; })();
  // Suggested questions: the ones the week calls for first, then the standing four, four in all.
  // "Kun styrke": the week counts strength sessions, not km
  const liftsDone = mode === "strength" ? [0, 1, 2, 3, 4, 5, 6].reduce((a, i) => a + (otherByDay[ymd(addDays(parseLocal(cur.key), i))] || []).filter((x) => kind(x.type) === "strength").length, 0) : 0;
  // A rolling plan (no race) has no last week: "Uge 4", not "Uge 4 af 16".
  const weekOf = (r, cap = true) => plan.rolling ? t(cap ? "Uge {i}" : "uge {i}", { i: r.i }) : t(cap ? "Uge {i} af {n}" : "uge {i} af {n}", { i: r.i, n: plan.weeks });
  // The line under the name in the header: the date, and the plan's week while the plan runs.
  const topDate = (() => { const d = new Date().toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" }); const on = todayStr >= plan.rows[0].key && !(p.raceDate && !plan.rolling && todayStr > p.raceDate); return `${d.charAt(0).toUpperCase()}${d.slice(1)}${on ? ` · ${weekOf(curBase, false)}` : ""}`; })();
  const suggested = (() => { const q = []; if (nextEvent && nextEvent.days >= 0 && nextEvent.days <= 7) q.push(t("Hvordan skal jeg gribe {name} an?", { name: nextEvent.name })); if (missedYesterday) q.push(t("Jeg sprang gårsdagens tur over – hvad nu?")); const lastDone = plan.rows.filter((r) => r.key < cur.key).pop(); const a = lastDone ? acwrFor(lastDone.key) : null; if (a && a.v > 1.3) q.push(t("Er min belastning for høj lige nu?")); const daily = restingHRSeries(p.wellness, { days: 28, until: todayStr }); const latest = daily.rows[daily.rows.length - 1]; const hrNow = latest && latest.day >= ymd(addDays(parseLocal(todayStr), -2)) ? latest.hr : log[cur.key]?.hr || (lastDone ? log[lastDone.key]?.hr : null); const normal = restNormal ?? (daily.rows.length >= 7 ? daily.normal : p.restHR); if (normal && hrNow >= normal + 4) q.push(t("Min hvilepuls er høj – skal jeg løbe i dag?")); return [...q, ...(SUGGESTED[plan.coach ? "race" : mode] || SUGGESTED.race).map((x) => t(x))].slice(0, 4); })();
  /* ---- "Send uge til træner": a compact text of one week, copied to the clipboard ---- */
  const num = (x, d = 1) => (x == null || x === "" ? null : Number(x).toLocaleString(locale(), { maximumFractionDigits: d }));
  const weekText = (r) => {
    const l = log[r.key] || {}; const a = acwrFor(r.key);
    const head = `Ultraplan · ${weekOf(r, false)} (${fmt(r.wkStart)}–${fmt(addDays(r.wkStart, 6))}) · ${t(r.phaseLabel || r.phase)}${r.recovery ? ` · ${t("restitution")}` : r.deload ? ` · ${t("let uge")}` : ""}`;
    const up = (+l.vert || 0) + climbSince(acts, { from: r.key, to: ymd(addDays(r.wkStart, 6)) }).stairs; // climb on runs, and on stairs
    const tot = `${t("Plan")} ${r.km} km · ${t("løbet {km} km", { km: num(l.km || 0) })}${l.xn ? ` · ${tn(l.xn, "1 andet pas", "{n} andre pas")} (${l.xmin} min)` : ""}${up ? ` · ${up} m+` : ""}`;
    const lines = DAYS.map((dn, i) => {
      const day = ymd(addDays(r.wkStart, i)); const ev = r.events?.[i];
      const runs = Object.values(acts).filter((x) => x.day === day && actKind(x.type) === "run").map((x) => [`${t("Løb")} ${num(x.km)} km`, x.hr ? `${t("puls")} ${x.hr}` : null, x.min ? `${fmtPaceMin(x.min / x.km)}/km` : null, x.vert ? `${x.vert} m+` : null, x.rpe ? `RPE ${x.rpe}` : null].filter(Boolean).join(" · "));
      const other = Object.values(acts).filter((x) => x.day === day && actKind(x.type) !== "run" && (x.min > 0 || x.km > 0)).map((x) => [`${actLabel(x)}${x.km > 0 ? ` ${num(x.km)} km` : ""}`, x.min ? `${x.min} min` : null, x.floors ? floorsText(x.floors) : null, x.hr ? `${t("puls")} ${x.hr}` : null, x.rpe ? `RPE ${x.rpe}` : null].filter(Boolean).join(" · "));
      const done = [...runs, ...other];
      const planned = ev ? `★ ${ev.name}` : r.days[i] ? `${t("plan")} ${r.days[i]} km` : liftDays.includes(i) ? liftName(i) : t("hvile");
      const future = day > todayStr;
      return `${dn} ${parseLocal(day).getDate()}/${parseLocal(day).getMonth() + 1}: ${done.length ? done.join(" | ") + (ev ? ` (★ ${ev.name})` : "") : future ? `(${planned})` : `– (${planned})`}`;
    });
    const well = [l.rpe ? `RPE ${l.rpe}${l.rpeAuto ? "~" : ""}` : null, l.hr ? t("hvilepuls {n}", { n: l.hr }) : null, l.sleep ? t("søvn {h} t", { h: num(l.sleep) }) : null, l.wt ? t("vægt {n} kg", { n: num(l.wt) }) : null, a ? `ACWR ${num(a.v, 2)}${a.est ? "~" : ""}` : null].filter(Boolean).join(" · ");
    const notes = [r.key === cur.key && adjRow ? (adjRow.adjusted.kind !== "acwr" ? adjRow.adjusted.label : `${t("Trænerråd")}: ${adjRow.adjusted.reason}`) : null, r.recovery ? t("Restitution efter {name}", { name: r.recovery.after }) : null, ...Object.values(r.events || {}).map((e) => `★ ${e.name}${e.km ? ` ${e.km} km` : ""}`), ...(r.sched || []).map((d, i) => (d?.note ? `${DAYS[i]}: ${d.note}` : null))].filter(Boolean);
    return [head, tot, "", ...lines, "", well, notes.length ? `${t("Noter")}: ${notes.join("; ")}` : null].filter((x) => x != null).join("\n");
  };
  const [sendMsg, setSendMsg] = useState(null);
  const sendWeek = async (r) => {
    const text = weekText(r);
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* fall back below */ }
    if (!ok) { try { const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); ok = document.execCommand("copy"); ta.remove(); } catch { ok = false; } }
    setSendMsg({ key: r.key, ok, text });
    setTimeout(() => setSendMsg((m) => (m && m.key === r.key && m.ok ? null : m)), 6000);
  };
  const sendBox = (r) => sendMsg?.key === r.key && (sendMsg.ok ? <div className="advice">{t("Uge {i} er kopieret. Sæt den ind i en besked til træneren.", { i: r.i })}</div>
    : <div className="advice warn">{t("Kunne ikke kopiere automatisk. Markér teksten og kopiér den:")}<textarea className="send-text" readOnly value={sendMsg.text} onFocus={(e) => e.target.select()} /></div>);
  const [mealShift, setMealShift] = useState(0); // "Andre forslag": rolls the day's meal ideas
  const nutritionFor = (dayType, around = {}) => {
    const targets = dayTargets({ bmr, weight: p.weight, body: p.body, goal: p.goal, diet: p.diet || "all", dayType, hybrid, km: around.km || 0 });
    return { targets, meals: mealIdeas({ diet: p.diet || "all", intol: p.intol || [], dayType, body: p.body, protein: targets.protein, weight: p.weight, shift: mealShift, ...around }) };
  };
  const planRows = plan.rows.map((r) => (r.key === cur.key ? cur : r));
  const pastWeeks = [...preRows.filter((r) => log[r.key]?.km > 0), ...planRows.filter((r) => r.key < cur.key)];
  const upcoming = planRows.filter((r) => r.key >= cur.key);

  const lastIdx = [...plan.rows.keys()].reverse().find((i) => loads[i] != null && plan.rows[i].key < todayKey); // last completed week
  const hrCap70 = hrAt(0.7, hp);
  // The week's two key sessions, as they stand: still ahead, done (a run that day of at least 70 % of the plan) or
  // missed (the day has passed without one). Once the hard session is done the line points at what comes next.
  const keyDay = (i, planKm) => {
    const d = ymd(addDays(parseLocal(cur.key), i)); const km = (actsByDay[d] || []).reduce((s, a) => s + (a.km || 0), 0);
    return km > 0 && km >= 0.7 * (planKm || 0) ? "done" : d < todayStr ? "missed" : "ahead"; // todayKey is the Monday
  };
  const qState = cur.qDay != null && cur.days[cur.qDay] > 0 ? keyDay(cur.qDay, cur.days[cur.qDay]) : null;
  const lState = cur.longDay != null && cur.lng > 0 ? keyDay(cur.longDay, cur.lng) : null;
  const qText = qState === "done" ? t("✓ Hård session {day} er løbet", { day: dayLow(cur.qDay) })
    : qState === "missed" ? t("Hård session {day} blev ikke løbet – lad den ligge", { day: dayLow(cur.qDay) })
    : qState ? t("Hård session {day}: {quality}", { day: dayLow(cur.qDay), quality: sessionName(cur.quality) }) : mode === "strength" ? tn(liftDays.length, "1 styrkepas", "{n} styrkepas") : t("Kun roligt");
  const lText = !lState ? null : lState === "done" ? t("✓ lang tur {km} km {day}", { km: cur.lng, day: dayLow(cur.longDay) })
    : lState === "missed" ? t("lang tur {day} blev ikke løbet", { day: dayLow(cur.longDay) })
    : qState && qState !== "ahead" ? t("Næste: lang tur {km} km {day}", { km: cur.lng, day: dayLow(cur.longDay) })
    : t("lang tur {km} km {day}", { km: cur.lng, day: dayLow(cur.longDay) });
  const rest = qState !== "ahead" && lState === "done" ? t("Resten af ugen roligt") : null;
  let advice = [qText, lText, rest].filter(Boolean).join(" · ") + ".";
  let warn = false;
  if (adjRow && adjRow.adjusted.kind === "sick") { advice = sickSt.phase === "sick" ? t("Syg: planen holder pause. Løb først igen, når du har været feberfri i et døgn.") : t("Tilbage efter sygdom: kun roligt i {n} dage, ingen hårde pas eller back-to-back. De tabte km hentes ikke ind.", { n: sickSt.len }); warn = sickSt.phase === "sick"; }
  else if (adjRow && adjRow.adjusted.kind === "progression") advice = adjRow.adjusted.basis === "avg3" ? t("Ugen er sat til {km} km: højst 25 % over snittet af dine sidste 3 uger ({amount}). Den hårde session står som planlagt.", { km: adjRow.km, amount: adjRow.adjusted.amount }) : t("Ugen er sat til {km} km: højst 25 % over sidste uges {amount}. Den hårde session står som planlagt.", { km: adjRow.km, amount: adjRow.adjusted.amount });
  else if (adjRow) { advice = t("Trænerråd ({reason}): ugen er skåret ned til {km} km. Kun roligt, puls under {hr}.", { reason: adjRow.adjusted.reason, km: adjRow.km, hr: hrCap70 }); warn = true; }
  else if (cur.recovery) advice = t("Restitution efter {name}: {km} km, kun roligt. {acwr}", { name: cur.recovery.after, km: cur.km, hr: hrCap70, acwr: loadHigh ? t("Høj ACWR ({v}) er ventet efter eventet.", { v: dec2(Math.max(lastA || 0, curA || 0)) }) : "" });
  else if (cur.unplaced >= 3) { advice = t('Din hverdag giver plads til {km} af de {target} km, planen gerne vil have i denne uge. Enten åbner du en dag mere under "Din hverdag", eller også accepterer du de {km} km – det er ikke en fejl at leve et normalt liv.', { km: cur.km, target: cur.target }); warn = true; }
  if (lastIdx != null && plan.rows[lastIdx].key === lastKey && !adjRow && !cur.recovery) { // only last week, not one further back
    const a = acwr[lastIdx]?.v; const l = log[plan.rows[lastIdx].key];
    if (a > 1.5) { advice = t("ACWR sidste uge var {acwr} – rødt. Hold denne uge på max {km} km, ingen hårde pas, og lad belastningen falde. Det er ikke at give op; det er at lade betonen hærde.", { acwr: dec2(a), km: Math.round(plan.rows[lastIdx].km * 0.75) }); warn = true; }
    else if (l?.km && l.km > plan.rows[lastIdx].km * 1.4) { advice = t("Du løb {km} km mod {plan} planlagt. Planens tal er et loft. Ram ugens {week} km – og ikke mere.", { km: l.km, plan: plan.rows[lastIdx].km, week: cur.km }); warn = true; }
    else if (l?.hr && (restingBaseline({ wellness: p.wellness, log, profileRest: p.restHR, beforeKey: plan.rows[lastIdx].key })?.normal ?? Infinity) + 7 <= l.hr) { advice = t("Hvilepuls {hr} er 7+ over din normal. Skær 30–50 % af ugens km, sov mere, spis mere.", { hr: l.hr }); warn = true; }
  }

  /* ---- what the app has learned about the runner (deterministic, see insights.js) ---- */
  const insights = useMemo(() => buildInsights({ plan, log, acts, p, todayKey, maxHR, includeHikes: p.includeHikes }), [plan, log, acts, p, todayKey, maxHR]);
  useEffect(() => { const v = insights.summary.easyPaceMinKm; const r = v > 0 ? Math.round(v * 20) / 20 : null; if (r !== planPace) setPlanPace(r); }, [insights.summary.easyPaceMinKm]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showAllFindings, setShowAllFindings] = useState(false);
  const applyInsight = (f) => { setP({ ...p, ...f.action.patch }); };

  /* ---- AI coach (Claude via /api/coach; the chat stays on this device) ---- */
  const [chat, setChat] = useState(() => loadChat());
  const [coachQ, setCoachQ] = useState("");
  const coachQRef = useRef(null); // the composer textarea: grows with the text, shrinks back after a send
  // Body goal, strength and today's nutrition targets, so the coach can answer about lifting and food too.
  const coachExtra = () => { const ti = (new Date().getDay() + 6) % 7; const v = cur.days[ti] || 0; const dt = dayTypeOf({ km: v, isLong: ti === cur.longDay, isHard: ti === cur.qDay, isRace: cur.isRace && ti === cur.longDay, lift: liftDays.includes(ti) }); const n = nutritionFor(dt); const sport = Object.fromEntries(weeklyMinutes(acts, { today: todayStr, weeks: 4, custom: p.sports }).filter((w) => w.total).map((w) => [w.key, Object.fromEntries(GROUPS.filter(([g]) => w.by[g]).map(([g, l]) => [l.toLowerCase(), w.by[g]]))])); const fl = floorsSince(acts, ymd(addDays(parseLocal(todayStr), -27))); return { minutter_pr_uge_og_sport: sport, ...(fl.n ? { trappemaskine_4_uger: { etager: fl.floors, meter_op_ca: fl.climb, pas: fl.n } } : {}), form: fitness ? { vo2max: fitness.vo2, målt: fitness.measured, kategori: fitness.category, percentil_for_alder_og_køn: fitness.percentile, fitnessalder: fitness.ageFloor ? "under 25" : fitness.fitnessAge } : null, krop_mål: p.body || "keep", syg: sickSt ? (sickSt.phase === "sick" ? { status: "syg nu", siden: sickSt.from, dag: sickSt.day } : { status: "tilbage efter sygdom", syg_fra: sickSt.from, rask_fra: sickSt.to, dag: sickSt.day, af: sickSt.len }) : null, træningsstil: plan.coach ? "trænerplan" : { race: "løb mod et løb", hybrid: "hybrid (styrke og løb vægtes lige)", strength: "kun styrke (ingen løbeplan)", fitness: "form uden løb (løbende plan, ingen løbsdato)" }[mode], styrke: { pas_pr_uge: liftDays.length, dage: liftDays.map((i) => DAYS[i]), udstyr: gearLabel(p.gear), pas: strengthPlan.sessions.map((x) => `${x.name}: ${x.exercises.map((e) => e.label || e.name).join(", ")}`), ...(p.lifts && Object.keys(p.lifts).length ? { seneste_kg: Object.fromEntries(Object.entries(p.lifts).slice(0, 24).map(([n, rows]) => [n, { kg: rows[rows.length - 1][1], dag: rows[rows.length - 1][0], pas: rows.length }])) } : {}) }, kost_i_dag: { dagtype: n.targets.dayType, kcal: n.targets.kcal, protein_g: n.targets.protein, kulhydrat_g: n.targets.carbs, fedt_g: n.targets.fat } }; };
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachErr, setCoachErr] = useState(null);
  // Ugens gennemgang: the AI coach's review of the last full week, kept per week on this device (like the chat).
  const [review, setReview] = useState(() => { try { const v = JSON.parse(localStorage.getItem("ultraplan-review") || "null"); return v && typeof v.text === "string" ? v : null; } catch { return null; } });
  const [reviewing, setReviewing] = useState(false);
  // The chat is a window of fixed height, like any chat: newest message at the bottom, scrolled into view.
  const chatRef = useRef(null);
  // The chat flows in the page (no inner scroll box): a new message scrolls the page so it sits just above the composer.
  const chatSeen = useRef(0);
  useEffect(() => {
    const n = chat.length * 2 + (coachBusy ? 1 : 0); // changes both when "Tænker…" appears and when the reply replaces it
    if (n === chatSeen.current || view !== "coach") { chatSeen.current = n; return; }
    chatSeen.current = n;
    const last = chatRef.current?.lastElementChild; if (last) last.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat, coachBusy, view]);
  const ask = async (q) => {
    const question = (q ?? coachQ).trim();
    if (!question || coachBusy) return;
    setCoachBusy(true); setCoachErr(null); setCoachQ(""); if (coachQRef.current) coachQRef.current.style.height = "auto";
    const history = chat.slice(-8).map(({ role, text }) => ({ role, text }));
    const next = [...chat, { role: "user", text: question, at: Date.now() }];
    setChat(next);
    try {
      const context = coachContext({ p, plan, cur, log, acts, acwrFor, insights, todayStr, maxHR, advice, extra: coachExtra() });
      const text = await askCoach({ question, history, context });
      const done = [...next, { role: "assistant", text, at: Date.now() }];
      setChat(done); saveChat(done);
    } catch (e) { setCoachErr({ text: e.message, setup: !!e.setup, login: !!e.login }); setChat(chat); }
    setCoachBusy(false);
  };
  const askReview = async () => {
    if (reviewing || coachBusy) return;
    setReviewing(true); setCoachErr(null);
    try {
      const context = coachContext({ p, plan, cur, log, acts, acwrFor, insights, todayStr, maxHR, advice, extra: coachExtra() });
      const question = "Giv ugens gennemgang af sidste uge (den seneste hele uge i seneste_uger). Tre korte afsnit uden overskrifter: først det der gik godt, så det der skal justeres, og til sidst ét konkret fokus for denne uge. Brug tallene. Højst 110 ord.";
      const text = await askCoach({ question, history: [], context });
      const v = { week: lastKey, text, at: Date.now() };
      setReview(v); try { localStorage.setItem("ultraplan-review", JSON.stringify(v)); } catch { /* ignore */ }
    } catch (e) { setCoachErr({ text: e.message, setup: !!e.setup, login: !!e.login }); }
    setReviewing(false);
  };
  // Let the coach propose plan parameters from the watch data; the engine builds the plan, the runner applies it.
  const [proposal, setProposal] = useState(null);
  const [proposing, setProposing] = useState(false);
  const PLAN_KEYS = [["peakScale", t("Top"), (v) => `${Math.round(v * 100)} %`], ["level", t("Niveau"), (v) => LEVELS_T.find(([k]) => k === v)?.[1].split(" – ")[0] || v], ["maxRunDays", t("Løbedage"), (v) => t("{n}/uge", { n: v })], ["longDay", t("Lang tur"), (v) => DAYS[v]], ["currentKm", t("Base"), (v) => t("{n} km/uge", { n: v })]];
  const proposalDiff = (pr) => PLAN_KEYS.filter(([k]) => pr[k] !== (k === "peakScale" ? p.peakScale || 1 : p[k])).map(([k, label, f]) => ({ k, label, from: f(k === "peakScale" ? p.peakScale || 1 : p[k]), to: f(pr[k]) }));
  const askForPlan = async () => {
    if (proposing) return;
    setProposing(true); setCoachErr(null); setProposal(null);
    try {
      const context = coachContext({ p, plan, cur, log, acts, acwrFor, insights, todayStr, maxHR, advice, extra: coachExtra() });
      const { proposal: pr, text } = await proposePlan({ context });
      setProposal({ ...pr, note: text || pr.note, diff: proposalDiff(pr) });
    } catch (e) { setCoachErr({ text: e.message, setup: !!e.setup, login: !!e.login }); }
    setProposing(false);
  };
  // The AI's strength session for today: only the numbers it needs, never a name or an e-mail.
  const askWorkout = ({ pas, wish }) => {
    const c = coachContext({ p, plan, cur, log, acts, acwrFor, insights, todayStr, maxHR, advice, extra: coachExtra() });
    const nights = Array.from({ length: 14 }, (_, k) => ymd(addDays(parseLocal(todayStr), -k))).filter((d) => p.wellness?.[d]).map((d) => { const w = p.wellness[d]; return { dato: d, søvn_t: w.sleep ?? null, hvilepuls: w.hr ?? null, hrv: w.hrv ?? null }; });
    const last = Object.values(acts).filter((a) => a.day <= todayStr).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12).map((a) => ({ dato: a.day, hvad: a.sport || a.type, min: a.min || null, km: a.km || null, puls: a.hr || null, rpe: a.rpe || null, ...(a.floors ? { etager: a.floors } : {}) }));
    return proposeWorkout({ wish, context: { dato: c.dato, status_nu: c.status_nu, løber: c.løber, løb: c.løb, plan: c.plan, seneste_uger: c.seneste_uger, krop_mål: c.krop_mål, syg: c.syg, styrke: c.styrke, minutter_pr_uge_og_sport: c.minutter_pr_uge_og_sport, nætter: nights, seneste_pas: last, plan_i_dag: planDay(0), plan_i_morgen: planDay(1), pas_i_dag: pas } });
  };
  const applyProposal = () => {
    if (!proposal) return;
    const { note, diff, ...patch } = proposal;
    // The long run only lands on the proposed day if that day offers time for it.
    const A = (p.sched?.A || defaultSched()).map((d, i) => (i === patch.longDay && AV[d.avail] < 3 ? { ...d, avail: "long" } : d));
    setP({ ...p, ...patch, sched: { ...(p.sched || {}), A }, coachMode: false }); setProposal(null);
  };

  const zones = [[t("Z1 restitution"), .5, .6, t("Gang, nedjog")], [t("Z2 aerob"), .6, .7, t("80 % af al løb. Hele sætninger.")], [t("Z3 tempo"), .7, .8, t("Behageligt hårdt")], [t("Z4 tærskel"), .8, .9, t("Én sætning ad gangen")], [t("Z5 VO2"), .9, 1, t("Kun korte intervaller")]];
  const maxKm = Math.max(...planRows.map((r) => r.km));

  if (!authReady || !ready || (user && !pulled)) return <div className="splash"><h1>Ultraplan</h1><p className="muted">{t("Et øjeblik…")}</p></div>;
  if (syncEnabled && !user) return (
    <div className="landing">
      <div className="landing-hero">
        <LangSwitch className="center" />
        <h1>Ultraplan</h1>
        <p className="lead">{t("Din ultraplan, bygget om din hverdag. Periodiseret træning, pulszoner, kost og belastningstjek, der regner selv ud fra dine tal.")}</p>
        <ul className="landing-list">
          <li><b>{t("Planen følger dit liv.")}</b> {t("Fortæl hvilke dage du har tid, hvornår børnene skal hentes, og hvor ofte du vil løbe. Planen lægger kun løb, hvor der er plads.")}</li>
          <li><b>{t("Dine ture fra uret.")}</b> {t("Hent Strava eller Garmin, eller tast turen på dagen. Ugens km og ACWR-belastning passer, også før ugen er slut.")}</li>
          <li><b>{t("Ærlige tal.")}</b> {t("Planens tal er et loft, ikke et gulv. Bliver belastningen for høj, siger appen det.")}</li>
        </ul>
      </div>
      <div className="panel landing-login">
        <h2>{t("Log ind")}</h2>
        <p className="muted">{t("Skriv din e-mail, så sender vi en kode. Ingen adgangskode. Ny bruger? Kontoen oprettes automatisk.")}</p>
        {loginForm}
        <p className="foot">{t("Dine data gemmes i din konto og følger med på alle enheder. Ikke lægefaglig rådgivning.")}</p>
      </div>
      <p className="foot" style={{ textAlign: "center" }}>Ultraplan {__APP_VERSION__}</p>
    </div>
  );

  if (!p.onboarded) return <ErrorBoundary area="onboarding"><Suspense fallback={null}><Onboarding initial={p} rerun={!!p.rerun} DAYS={DAYS} AVAIL={AVAIL_T} LEVELS={LEVELS_T} buildPlan={buildPlan}
    onDone={(final) => { const { rerun, ...rest } = final; setP({ ...rest, onboarded: true, v: PROFILE_VERSION }); window.scrollTo(0, 0); }} /></Suspense></ErrorBoundary>;

  // Fremgang → Log: the week table alone, newest first; pre-plan weeks behind a button below it.
  const renderLog = () => (
  <div className="panel scroll" id="log">
    <table>
      <thead><tr><th scope="col">{t("Uge")}</th><th scope="col" className="num">{t("Plan")}</th><th scope="col">{t("Løbet km")}</th><th scope="col" className="hide-phone">RPE</th><th scope="col" className="hide-phone">{t("Hvilepuls")}</th><th scope="col" className="hide-phone">{t("Vægt")}</th><th scope="col" className="hide-phone">{t("Søvn t")}</th><th scope="col" className="num hide-phone">{t("Belastning")}</th><th scope="col" className="num">ACWR</th></tr></thead>
      <tbody>
        {[...planRows.filter((r) => r.key <= cur.key).reverse(), ...(showPre ? [...preRows].reverse() : [])].map((r) => {
          const l = log[r.key] || {};
          const a = acwrFor(r.key); const ld = loadOf(l);
          const open = openWeek === r.key;
          return (
            <Fragment key={r.key}>
            <tr className={r.pre ? "pre" : ""} style={!r.pre && r.i === cur.i ? { background: "#1c1c1c" } : undefined}>
              <td style={{ whiteSpace: "nowrap" }}>
                <button type="button" className={`wk ${open ? "on" : ""}`} onClick={() => setOpenWeek(open ? null : r.key)} title={t("Vis dagene i ugen")} aria-expanded={open}>
                  <span className="chev">{open ? "▾" : "▸"}</span>{r.pre ? <span className="muted">{t("{n} uger før", { n: -r.i })}</span> : <b>{r.i}</b>} <span className="muted hide-phone">{fmt(r.wkStart)}</span>
                </button>
                {r.key === todayKey && <> <span className="pill l" title={t("Ugen er ikke slut – tallene er foreløbige")}>{t("i gang")}</span></>}
              </td>
              <td className="num">{r.pre ? (ld == null && baseline ? <span className="muted" title={t("Antaget: km/uge nu × RPE 5")}>~{p.currentKm}</span> : "") : r.km}</td>
              <td>{logCell(r.key, "km")}{effTag(l)}</td><td className="hide-phone">{logCell(r.key, "rpe", r.key === cur.key)}</td><td className="hide-phone">{logCell(r.key, "hr", r.key === cur.key)}</td><td className="hide-phone">{logCell(r.key, "wt", r.key === cur.key)}</td><td className="hide-phone">{logCell(r.key, "sleep", r.key === cur.key)}</td>
              <td className="num hide-phone">{ld ?? (r.pre && baseline ? <span className="muted" title={t("Antaget belastning")}>~{baseline}</span> : "")}</td>
              <td className="num">{rpeOff(r.key) && r.key !== todayKey && <button type="button" className="rpe-flag" onClick={() => setOpenWeek(r.key)} title={t("Ugens RPE ser forkert ud – åbn ugen")} aria-label={t("Ugens RPE ser forkert ud – åbn ugen")}>!</button>}{r.key === todayKey ? <span className="pill l" title={t("Ugen er ikke slut – tallene er foreløbige")}>–</span> : <span className={`pill ${cls(a?.v)}`} title={a?.est ? t("Bygger delvist på estimater (antaget baseline eller RPE fra puls)") : undefined}>{a ? (a.est ? "~" : "") + dec2(a.v) : "–"}</span>}</td>
            </tr>
            {open && (
              <tr className="dayrow"><td colSpan={9}>
                <div className="phone-only weekfields">
                  <label>{t("Ugens RPE")}{logCell(r.key, "rpe", r.key === cur.key)}</label><label>{t("Hvilepuls")}{logCell(r.key, "hr", r.key === cur.key)}</label><label>{t("Søvn t")}{logCell(r.key, "sleep", r.key === cur.key)}</label><label>{t("Vægt")}{logCell(r.key, "wt", r.key === cur.key)}</label>
                </div>
                {rpeNote(r.key)}
                {renderDayGrid(r)}
                {log[r.key]?.xmin > 0 && <div className="muted" style={{ marginTop: 6 }}>{t("Andre pas: {n} · {min} min.", { n: log[r.key].xn, min: log[r.key].xmin, load: Math.round(log[r.key].xload / 12) })}</div>}
                {!r.pre && <div className="import-row" style={{ marginTop: 8 }}><button type="button" className="btn ghost small" onClick={() => sendWeek(r)}>{t("Send uge til træner")}</button></div>}
                {!r.pre && sendBox(r)}
                {dayEdit?.key === r.key && renderDayForm(r.pre ? null : r.days[dayEdit.i])}
              </td></tr>
            )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
    {preRows.length > 0 && <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={() => setShowPre((v) => !v)}>{showPre ? t("Skjul ugerne før planen") : t("Vis {n} uger før planen", { n: preRows.length })}</button>}
    <p className="foot">{t("⌚ = fra uret · ~ = estimat · kommende uger står under Plan.")}</p>
  </div>
  );
  // Fremgang with no data yet: get data in (Strava or files) or log on I dag. Shown under the segment on both views.
  const emptyCard = nActs === 0 && !Object.values(log).some((l) => l?.km) ? (
    <div className="empty">
      <b>{t("Ingen ture endnu")}</b>
      <span>{t("Log dagens tur på I dag, eller hent dine ture fra Strava eller filer.")}</span>
      <div className="import-row">
        <button className="btn strava-btn" type="button" disabled={strava.busy} onClick={user && syncEnabled && strava.connected === false ? connectStrava : () => { setView("more"); setOpenMore("strava"); }}>{t("Forbind Strava")}</button>
        <button className="btn ghost" type="button" onClick={() => { setView("more"); setOpenMore("files"); }}>{t("Hent fra filer")}</button>
      </div>
    </div>
  ) : null;
  // Data sources under Indstillinger → Data: Strava and file import, closed accordions opened by setOpenMore().
  const renderSources = () => (
    <>
      <details className="panel acc" id="strava" open={openMore === "strava"}>
        <summary><h2>Strava</h2><span className="acc-sum">{!syncEnabled || !user ? t("Kræver login") : strava.connected ? `${strava.athlete || t("forbundet")}${strava.lastSync ? ` · ${t("synk")} ${new Date(strava.lastSync).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}` : t("Ikke forbundet")}</span><span className="chev" aria-hidden="true">›</span></summary>
        <div className="import">
          {!syncEnabled ? <p className="muted">{t("Strava kræver login, og login er ikke sat op i denne udgave.")}</p>
            : !user ? <><p className="muted">{t("Strava kræver login. Appen henter så dine ture selv, hver gang du åbner den.")}</p><button className="btn" type="button" onClick={() => setOpenMore("konto")}>{t("Log ind")}</button></>
            : strava.connected ? (
              <>
                <p className="muted">{t("Nye ture hentes, hver gang du åbner appen. Løb tæller i km, styrke og HIIT i minutter. Søvn, hvilepuls og HRV har Strava ikke. Dem henter Garmin herunder, eller du lægger rapporterne ind under Hent fra filer.")}</p>
                <div className="import-row">
                  <button className="btn" type="button" disabled={strava.busy} onClick={() => runStravaSync()}>{strava.busy ? t("Henter…") : t("Hent nu")}</button>
                  <button className="btn ghost" type="button" disabled={strava.busy} onClick={disconnectStrava}>{t("Afbryd Strava")}</button>
                </div>
              </>
            ) : (
              <>
                <p className="muted">{t("Forbind Strava, så henter appen dine ture selv, hver gang du åbner den: løb, styrke, HIIT og cykling fra de sidste 120 dage og alt nyt fremover. Garmin sender automatisk til Strava, når de er koblet sammen i Garmin Connect (Indstillinger → Tilsluttede apps).")}</p>
                <button className="btn strava-btn" type="button" disabled={strava.busy || strava.connected === null} onClick={connectStrava}>{strava.busy ? t("Et øjeblik…") : t("Forbind Strava")}</button>
              </>
            )}
          {strava.msg && <div className={`advice ${strava.msg.warn ? "warn" : ""}`}>{strava.msg.text}</div>}
          {strava.msg && !strava.msg.warn && <button type="button" className="btn ghost small" style={{ marginTop: 8 }} onClick={() => { setView("log"); setOpenMore(null); window.scrollTo(0, 0); }}>{t("Se loggen")}</button>}
        </div>
      </details>
      <details className="panel acc" id="garmin" open={openMore === "garmin"}>
        <summary><h2>Garmin</h2><span className="acc-sum">{!syncEnabled || !user ? t("Kræver login") : garmin.connected ? `${t("forbundet")}${garmin.lastSync ? ` · ${t("synk")} ${new Date(garmin.lastSync).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}` : t("Ikke forbundet")}</span><span className="chev" aria-hidden="true">›</span></summary>
        <div className="import">
          {!syncEnabled ? <p className="muted">{t("Garmin kræver login, og login er ikke sat op i denne udgave.")}</p>
            : !user ? <><p className="muted">{t("Garmin kræver login. Appen henter så hvilepuls, søvn og HRV selv.")}</p><button className="btn" type="button" onClick={() => setOpenMore("konto")}>{t("Log ind")}</button></>
            : garmin.connected ? (
              <>
                <p className="muted">{t("Hvilepuls, søvn og HRV hentes dag for dag, hver gang du åbner appen. Ture kommer stadig fra Strava.")}</p>
                <div className="import-row">
                  <button className="btn" type="button" disabled={garmin.busy} onClick={() => runGarminSync()}>{garmin.busy ? t("Henter…") : t("Hent nu")}</button>
                  <button className="btn ghost" type="button" disabled={garmin.busy} onClick={disconnectGarmin}>{t("Afbryd Garmin")}</button>
                </div>
              </>
            ) : (
              <form className="garmin-key" onSubmit={(e) => { e.preventDefault(); connectGarmin(); }}>
                <p className="muted">{t("Lav en personlig API-nøgle i Garmin Connect (Indstillinger → Personal API, gyldig 1 år) og sæt den ind her. Den sendes én gang til appens server, gemmes dér og vises aldrig igen. Del den ikke andre steder.")}</p>
                <label>{t("Garmin-nøgle")}<input type="password" autoComplete="off" spellCheck={false} value={garmin.key} onChange={(e) => setGarmin((x) => ({ ...x, key: e.target.value }))} placeholder={t("indsæt nøglen")} /></label>
                <button className="btn" type="submit" disabled={garmin.busy || garmin.connected === null || garmin.key.trim().length < 20}>{garmin.busy ? t("Et øjeblik…") : t("Forbind Garmin")}</button>
              </form>
            )}
          {garmin.msg && <div className={`advice ${garmin.msg.warn ? "warn" : ""}`}>{garmin.msg.text}</div>}
        </div>
      </details>
      <details className="panel acc" id="files" open={openMore === "files"}>
        <summary><h2>{t("Hent fra filer")}</h2><span className="acc-sum">{nActs > 0 ? t("{n} aktiviteter", { n: nActs }) : t("Garmin, Strava, Excel")}</span><span className="chev" aria-hidden="true">›</span></summary>
        <div className="import">
          <p className="muted">{t('CSV, Excel, GPX, TCX, FIT eller Stravas zip – flere filer ad gangen. Garmins rapporter (søvn, hvilepuls, vægt, VO2 max, HRV) lægges i loggen pr. uge.')}</p>
          <div className="import-row">
            <input ref={fileRef} aria-label={t("Vælg filer")} type="file" multiple onChange={onFiles} disabled={importing} />
            {importing && <span className="muted">{t("Læser…")}</span>}
            <label className="check"><input type="checkbox" checked={!!p.includeHikes} onChange={(e) => setHikes(e.target.checked)} /> {t("Tæl vandring og gang med")}</label>
          </div>
          <details className="paste">
            <summary>{t("Kan telefonen ikke vælge filen? Indsæt teksten")}</summary>
            <p className="muted">{t("Åbn CSV-, GPX- eller TCX-filen i en tekstviser (fx Google Drive eller Filer), markér alt, kopiér, og sæt det ind her.")}</p>
            <textarea aria-label={t("CSV-tekst")} rows={4} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={",Resting Heart Rate\n09/25/2026,52\n…"} disabled={importing} />
            <button className="btn ghost" type="button" disabled={importing || !pasteText.trim()} onClick={() => { const txt = pasteText.trim(); const ext = /<TrainingCenterDatabase/i.test(txt) ? "tcx" : /<gpx[\s>]/i.test(txt) ? "gpx" : "csv"; importFiles([new File([txt], `${t("indsat")}.${ext}`, { type: ext === "csv" ? "text/csv" : "application/xml" })]); setPasteText(""); }}>{t("Importér teksten")}</button>
          </details>
          <div className="import-row" style={{ display: "none" }}>
          </div>
          {importMsg && <div className={`advice ${importMsg.warn ? "warn" : ""}`}>{importMsg.text}</div>}
          {nActs > 0 && (
            <div className="import-row muted">
              <span>{t("{n} aktiviteter gemt på telefonen", { n: nActs })}{recentAvg != null ? ` · ${t("snit sidste 4 uger {km} km/uge", { km: recentAvg })}` : ""}</span>
              {recentAvg != null && recentAvg !== p.currentKm && <button className="btn ghost" onClick={() => setP({ ...p, currentKm: recentAvg })}>{t("Brug {km} som km/uge nu", { km: recentAvg })}</button>}
              <button className="btn ghost" onClick={clearImports}>{t("Fjern importerede")}</button>
            </div>
          )}
          {preLogged < 4 && cur.i <= 4 && <div className="muted" style={{ margin: "6px 0 10px" }}>{t("ACWR-baseline: de 4 uger før planen antages til {km} km × RPE 5, indtil du henter eller taster dem.", { km: p.currentKm })}</div>}
          {nActs > 0 && (
            <details className="actlist">
              <summary>{t("Importerede ture ({n})", { n: nActs })}</summary>
              <div className="scroll">
                <table>
                  <thead><tr><th>{t("Dato")}</th><th>{t("Type")}</th><th className="num">Km</th><th className="num">Min</th><th className="num">{t("Puls")}</th><th>{t("Tæller i uge")}</th><th>{t("Kilde")}</th><th></th></tr></thead>
                  <tbody>
                    {actList.slice(0, 300).map((x) => {
                      const k = kind(x.type); const counts = k === "run" || (k === "hike" && p.includeHikes);
                      const wk = ymd(mondayOf(parseLocal(x.day)));
                      return (
                        <tr key={x.id} style={counts ? undefined : { opacity: .45 }}>
                          <td style={{ whiteSpace: "nowrap" }}>{fmt(parseLocal(x.day))} <span className="muted">{new Date(x.date).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</span></td>
                          <td>{x.type || "–"}{x.name ? <span className="muted"> · {x.name.slice(0, 30)}</span> : ""}</td>
                          <td className="num">{x.km}</td><td className="num">{x.min ?? ""}</td><td className="num">{x.hr ?? ""}</td>
                          <td style={{ whiteSpace: "nowrap" }}>{counts ? t("uge fra {date}", { date: fmt(parseLocal(wk)) }) : k === "hike" ? (x.min > 0 ? t("som gang · min × RPE") : t("nej (ingen minutter)")) : x.min > 0 ? t("som {type} · min × RPE", { type: xLabel(x.type).toLowerCase() }) : t("nej (ingen minutter)")}</td>
                          <td className="muted">{t(x.source)}</td>
                          <td><button type="button" className="btn ghost" style={{ padding: "3px 8px", fontSize: 12 }} onClick={() => removeActivity(x.id)}>{t("Slet")}</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {actList.length > 300 && <p className="muted">{t("Viser de 300 nyeste af {n}.", { n: actList.length })}</p>}
              </div>
            </details>
          )}
          <details>
            <summary>{t("Sådan finder du filerne")}</summary>
            <ul>
              <li><b>{t("Strava, alle ture på én gang:")}</b> {t('strava.com → Settings → My Account → "Download or Delete Your Account" → Request archive. Du får en zip på mail; pak den ud og vælg')} <code>activities.csv</code>.</li>
              <li><b>{t("Strava, én tur:")}</b> {t("åbn turen → ⋯ → Export GPX.")}</li>
              <li><b>{t("Garmin Connect, mange ture:")}</b> {t('connect.garmin.com → Aktiviteter → filtrér på løb → "Eksportér CSV" øverst til højre.')}</li>
              <li><b>{t("Garmin Connect, én tur:")}</b> {t("åbn turen → tandhjul → Eksportér til GPX eller TCX. En FIT-fil direkte fra uret (GARMIN → Activity) virker også, også en tur uret ikke kunne gemme færdig.")}</li>
              <li><b>{t("Telefonen vil kun vise billeder, eller filen er spærret af en arbejdsprofil:")}</b> {t("åbn CSV-filen i en tekstviser, kopiér alt, og brug Indsæt teksten ovenfor.")}</li>
              <li><b>{t("Garmin Connect, hvilepuls dag for dag:")}</b> {t("connect.garmin.com i browseren (ikke Garmin-appen) → Puls → vælg 4 uger → ⋮ → Eksportér. Dagene vises på Overblik, ugerne lander i loggen. 1 år giver kun ugetal.")}</li>
              <li><b>{t("Garmin Connect, søvn:")}</b> {t('Rapporter → Søvn → vælg 1 år → Eksportér (Sleep.csv). Ugerne får "Søvn t" udfyldt.')}</li>
              <li><b>{t("Garmin Connect, rapporter:")}</b> {t("Rapporter → vælg fx VO2 Max, HRV Status, Average Heart Rate (hvilepuls) eller vægt → 1 år → Eksportér. Daglige, ugentlige og månedlige rækker forstås alle; tallene lægges i loggen pr. uge.")}</li>
              <li><b>{t("Hvilepuls fra en tabel:")}</b> {t('en CSV med en dato-kolonne og en kolonne "Resting" virker også.')}</li>
              <li><b>{t("Eget regneark:")}</b> {t("kolonnerne Dato, Km og gerne Tid og RPE. RPE gættes ud fra pulsen, hvis feltet er tomt; rapporter om tempo og distance springes over.")}</li>
            </ul>
          </details>
        </div>
      </details>
    </>
  );
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand" onClick={() => { setView("today"); setOpenMore(null); window.scrollTo(0, 0); }} aria-label={t("Til forsiden")}>Ultraplan<small aria-hidden="true">{topDate}</small></button>
          <div className="topbar-right">
            {hasRace && <button type="button" className="topbar-race" onClick={goRaceDay} title={`${t("Løbsdag")} · ${t("løbsplan, pacing og pakkeliste")}${p.raceName ? ` · ${p.raceName}` : ""}`}>{p.raceDate && ymd(new Date()) === p.raceDate ? <><b>★</b> <span className="phone-only">{t("Løbsdag")}</span><span className="hide-phone">{t("Løbsdag: {race}", { race: p.raceName || t("løbet") })}</span></> : <><b>{daysToRace}</b> <span className="phone-only">{tn(daysToRace, "dag", "dage")}</span><span className="hide-phone">{tn(daysToRace, "dag til {race}", "dage til {race}", { race: p.raceName || t("løbet") })}</span></>}</button>}
            <button type="button" className={`icon-btn ${view === "more" ? "on" : ""}`} data-tab="more" onClick={() => { setView("more"); setOpenMore(null); window.scrollTo({ top: 0 }); }} aria-label={t("Indstillinger")} aria-current={view === "more" ? "page" : undefined}><Icon name="tune" size={22} /></button>
          </div>
        </div>
      </header>
      <nav className="tabbar" aria-label={t("Hovedmenu")}>
        {[["today", "I dag", "today"], ["plan", "Plan", "plan"], ["train", "Træning", "train"], ["overblik", "Fremgang", "progress"], ["coach", "Træner", "coach"]].map(([k, l, ic]) => { const on = view === k || (k === "overblik" && view === "log"); return (
          <button key={k} data-tab={k} className={on ? "on" : ""} onClick={() => { setView(k); setOpenMore(null); window.scrollTo({ top: 0 }); }} aria-current={on ? "page" : undefined}><span className="ic"><Icon name={on ? `${ic}On` : ic} />{k === "train" && ses && !on && <i className="live" title={t("Pas i gang")} />}</span>{t(l)}</button>); })}
      </nav>

      <main key={view === "log" ? "overblik" : view} className="wrap stack view-in" data-view={view}>
        {updateReady && <div className="advice update"><span><b>{t("Ny udgave klar.")}</b> {t("Genindlæs for at få den.")}</span><button className="btn small" type="button" onClick={() => window.location.reload()}>{t("Opdater")}</button></div>}
        {view === "today" && (() => {
          const ti = (new Date().getDay() + 6) % 7;
          const v = cur.days[ti]; const d = cur.sched[ti] || {}; const sickNow = sickSt?.phase === "sick"; const lift = !sickNow && liftDays.includes(ti);
          const long = ti === cur.longDay && v > 0 && !cur.events?.[ti], hard = ti === cur.qDay && v > 0 && !cur.events?.[ti], b2b = cur.sun > 0 && ti === (cur.longDay + 1) % 7 && v > 0 && !cur.events?.[ti];
          const raceDay = todayStr === p.raceDate;
          const ev = !raceDay ? cur.events?.[ti] || null : null; // an event from the coach plan replaces the plan's day
          const kind = ev ? ev.name : raceDay ? t("Løbsdag") : v ? (long ? t("Lang tur") : hard ? t("Hård session") : b2b ? t("Back-to-back") : t("Rolig tur")) : lift ? liftName(ti) : t("Hvile");
          const easy = v > 0 && !long && !hard && !b2b && !ev; const hrCap = hrAt(0.7, hp);
          const carbs = cur.phase === "Ultra-prep" ? "60–90" : "40–60";
          const session = lift ? sessionFor(ti) : null;
          const todayNut = nutritionFor(dayTypeOf({ km: v, isLong: long, isHard: hard, isRace: raceDay, lift }), { time: d.time || "", km: v, carbsPerHour: carbs });
          const ran = dayKm[ti]; const didOther = otherByDay[todayStr] || []; const didStrength = didOther.some((x) => actKind(x.type) === "strength");
          const done = v > 0 ? ran >= v * 0.9 : lift ? didStrength : didOther.length > 0;
          const todayRuns = actsByDay[todayStr] || [];
          const todayVert = Math.round(todayRuns.reduce((s, x) => s + (x.vert || 0), 0)); // the day's climb across all runs
          const rpeNow = todayRuns.find((a) => a.rpe)?.rpe || null;
          const otherKm = didOther.reduce((s, a) => s + (a.km || 0), 0);
          // What the big button does next. A session typed by hand can be corrected (the form replaces it); one from the
          // watch cannot, so the button offers to add a session instead. On a run + strength day the missing one leads.
          const typedMove = [...todayRuns, ...didOther].find((a) => a.source === "Manuel" && !a.sport && actKind(a.type) !== "strength") || null;
          const typedStrength = didOther.find((a) => a.source === "Manuel" && !a.sport && actKind(a.type) === "strength") || null;
          const moved = ran > 0 || didOther.some((a) => actKind(a.type) !== "strength");
          const runAction = moved ? (typedMove ? { label: typedMove.type === "Walk" ? t("Ret dagens gang") : t("Ret dagens tur"), type: typedMove.type, edit: typedMove.id } : { label: t("Tilføj et pas"), type: null }) : { label: t("Log dagens tur"), type: "Run" };
          const liftAction = didStrength ? (typedStrength ? { label: t("Ret styrken"), type: "Strength", edit: typedStrength.id } : null) : { label: t("Log styrken"), type: "Strength" };
          let primary, secondary = null;
          if (ev) primary = moved ? runAction : { label: t("Log {name}", { name: ev.name }), type: ev.kind === "walk" ? "Walk" : "Run" };
          else if (raceDay) primary = runAction;
          else if (v > 0 && lift) { if (moved && !didStrength) { primary = liftAction; secondary = runAction; } else { primary = runAction; secondary = liftAction; } }
          else if (v > 0) primary = runAction;
          else if (lift) primary = didStrength ? (typedStrength ? { label: t("Ret dagens styrke"), type: "Strength", edit: typedStrength.id } : { label: t("Tilføj et pas"), type: null }) : { label: t("Log styrke"), type: "Strength" };
          else primary = moved || didOther.length ? runAction : { label: t("Log et pas"), type: null, quiet: true }; // a rest day does not shout for a session
          // What tomorrow holds, for the rest-day card: the next day in this week, or next week's Monday.
          const tomorrow = sickNow ? null : (() => { const r2 = ti < 6 ? cur : plan.rows.find((r) => r.key > cur.key) || null; const j = ti < 6 ? ti + 1 : 0; if (!r2) return null; const v2 = r2.days[j] || 0; const e2 = r2.events?.[j]; const l2 = liftDays.includes(j);
            if (e2) return `★ ${e2.name}`; if (r2.isRace && j === r2.longDay) return t("Løbsdag"); if (v2 > 0) return `${j === r2.longDay ? t("Lang tur") : j === r2.qDay ? t("Hård session") : t("Rolig tur")} ${v2} km${l2 ? ` + ${liftName(j)}` : ""}`; if (l2) { const s2 = sessionFor(j); return s2 ? `${s2.name}${s2.focus ? ` · ${s2.focus}` : ""}` : liftName(j); } return t("Hvile"); })();
          const pct = mode === "strength" ? Math.min(100, Math.round((liftsDone / Math.max(1, liftDays.length)) * 100)) : Math.min(100, Math.round(((curLog.km || 0) / Math.max(1, cur.km)) * 100));
          const dateStr = new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
          if (afterRace) return (
            <>
              <div className="today-date">{dateStr.charAt(0).toUpperCase() + dateStr.slice(1)}</div>
              <section className="panel today done">
                <h2 className="today-kind">{t("{race} er overstået", { race: p.raceName || t("Løbet") })}</h2>
                <div className="today-km"><b className="today-rest text">{t("Tillykke")}</b></div>
                <div className="today-sub">{t("Tag mindst en uge helt fri, og løb kun roligt de næste 2–3 uger. Så er du klar til at sætte et nyt mål.")}</div>
                <button className="btn big" type="button" onClick={() => setP({ ...p, onboarded: false, rerun: true })}>{t("Sæt et nyt løb")}</button>
              </section>
            </>
          );
          if (beforePlan) { const days = Math.round((parseLocal(plan.rows[0].key) - parseLocal(todayStr)) / 86400000); return (
            <>
              <div className="today-date">{dateStr.charAt(0).toUpperCase() + dateStr.slice(1)}</div>
              <section className="panel today">
                <h2 className="today-kind">{t("Planen starter mandag {date}", { date: fmt(plan.rows[0].wkStart) })}</h2>
                <div className="today-km"><b>{days}</b><span>{days === 1 ? t("dag") : t("dage")}</span></div>
                <div className="today-sub">{t("Uge 1 er {km} km i {phase}. Indtil da: løb roligt, sov godt, og log det du løber, så ACWR-tallet bliver ægte fra dag ét.", { km: plan.rows[0].km, phase: t(plan.rows[0].phase).toLowerCase() })}</div>
                <button className="btn big" type="button" onClick={() => setView("plan")}>{t("Se planen")}</button>
                <button className="btn ghost" type="button" style={{ marginTop: 8 }} onClick={() => setView("more")}>{t("Flyt startdato")}</button>
              </section>
            </>
          ); }
          return (
            <>
              <div className="today-head">
                <h1 className="today-date sr-only">{dateStr.charAt(0).toUpperCase() + dateStr.slice(1)}</h1>
                <div className="meta-chips">
                  {nextEvent && !(nextEvent.days >= 1 && nextEvent.days <= 3) && <span className="meta-chip event">★ {nextEvent.date === todayStr ? t("{name} i dag", { name: nextEvent.name }) : tn(nextEvent.days, "{name} i morgen", "{name} om {n} dage", { name: nextEvent.name })}</span>}
                </div>
              </div>
              {coachOfferBox}
              {dagsform && (() => { const dec = (n) => String(n).replace(".", getLang() === "da" ? "," : "."); const hrP = dagsform.parts.find((x) => x.k === "hr"); const slP = dagsform.parts.find((x) => x.k === "sleep");
                return (
                <details className={`readiness ${dagsform.level}`} id="readiness">
                  <summary><Rings form={dagsform} /><span className="rd-text"><b>{t("Dagsform")} · {dagsform.level === "good" ? t("klar til dagens pas") : dagsform.level === "ok" ? t("hold igen i dag") : t("tag den roligt i dag")}</b><small>{t("Hvilepuls {hr} (normal {n})", { hr: hrP.hr, n: hrP.normal })}{slP ? ` · ${t("søvn {h} t", { h: dec(slP.sleep) })}` : ""}{dagsform.day !== todayStr ? ` · ${t("fra i går")}` : ""}</small></span></summary>
                  <ul>{dagsform.parts.map((x) => <li key={x.k}><span>{formLine(x)}</span><b>{x.pts < 0 ? `−${dec(-x.pts)}` : t("intet fradrag")}</b></li>)}</ul>
                  <p className="muted">{formWhy(dagsform)}</p>
                </details>); })()}
              {lastWeek && ti <= 2 && (
                <div className="advice recap">
                  <b>{t("Sidste uge:")}</b> {t("{km} af {plan} km", { km: lastWeek.km, plan: lastWeek.plan })}{lastWeek.pct != null && (lastWeek.pct < 85 || lastWeek.pct > 120) ? ` (${lastWeek.pct} %)` : ""}{lastWeek.xn ? ` · ${tn(lastWeek.xn, "1 andet pas", "{n} andre pas")} (${lastWeek.xmin} min)` : ""}{lastWeek.acwr != null ? ` · ACWR ${dec2(lastWeek.acwr)}` : ""}{lastWeek.sleep ? ` · ${t("søvn {h} t", { h: lastWeek.sleep })}` : ""}. {lastWeek.verdict}
                </div>
              )}
              {nextEvent && nextEvent.days >= 1 && nextEvent.days <= 3 && (() => { const f = nextEvent.hours ? fuelling({ totalMin: nextEvent.hours * 60 }) : null; const when = parseLocal(nextEvent.date).toLocaleDateString(locale(), { weekday: "long" }); return (
                <div className="advice event-prep">
                  <b>★ {nextEvent.days === 1 ? t("{name} i morgen", { name: nextEvent.name }) : t("{name} om {n} dage", { name: nextEvent.name, n: nextEvent.days })}</b>
                  <div>{when.charAt(0).toUpperCase() + when.slice(1)}{nextEvent.start ? ` ${t("kl. {time}", { time: nextEvent.start })}` : ""}{nextEvent.km ? ` · ${nextEvent.km} km` : ""}</div>
                  {f && <div>{t("Ca. {time} undervejs: {g} g kulhydrat i timen, ca. {gels} geler i alt, {ml} l at drikke.", { time: fmtHours(nextEvent.hours), g: f.carbsPerHour, gels: f.gels, ml: (f.ml / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 }) })}</div>}
                  <div>{nextEvent.days === 1 ? t("Pak tasken i aften: sko, mad, flasker, jakke. Intet nyt på dagen.") : t("Tjek vejr, sko og mad nu, så det ikke er gæt på dagen.")}</div>
                  {nextEvent.note && <div className="muted">{nextEvent.note}</div>}
                </div>); })()}
              {missedYesterday && <div className="advice missed">{missedYesterday.other.length ? t("I går: {km} km planlagt, du lavede {what} i stedet. Lad turen ligge.", { km: missedYesterday.km, what: otherText(missedYesterday.other).toLowerCase() }) : t("I går: {km} km planlagt, ikke løbet. Lad den ligge, planens tal er et loft.", { km: missedYesterday.km })}</div>}
              {/* Desktop: two independent columns (today + food | the week), so a short rest-day card never leaves a
                  gap under it; on a phone both wrappers are display: contents and the order stays today, week, food. */}
              <div className="today-a">
              <section className={`panel today ${done ? "done" : ""} kind-${raceDay || ev ? "race" : long ? "long" : hard ? "hard" : b2b ? "b2b" : v > 0 ? "easy" : lift ? "lift" : "rest"}`}>
                {(v > 0 || raceDay || ev || (lift && session)) && <h2 className="today-kind">{ev ? "★ " : ""}{kind}{d.time && v > 0 ? ` · ${TIME_ICON[d.time]} ${TIMES_T.find(([k]) => k === d.time)?.[1].toLowerCase()}` : ""}</h2>}
                <div className="today-km">{ev && !(ran > 0) && !didOther.length ? (ev.km ? <><b>{ev.km}</b><span>km</span></> : <b className="today-rest text">★</b>) : raceDay && !(ran > 0) ? <><b>{p.raceKm}</b><span>km</span></> : ran > 0 ? <><b>{ran}</b><span>km</span></> : ev && otherKm > 0 ? <><b>{otherKm}</b><span>km</span></> : v > 0 ? <><b>{v}</b><span>km</span></> : <b className="today-rest text">{lift && session ? session.focus : kind}</b>}</div>
                {!sickSt && !raceDay && !ev && dagsform?.day === todayStr && (() => { const run = v > 0 && !(ran > 0) && !didOther.length; const a = formAdvice(dagsform, { hard, long: long || b2b, run, lift: lift && !didStrength, hrCap }); return a ? <div className="advice amber form-note">{a}</div> : null; })()}
                {hard && <div className="today-sub"><b>{sessionName(cur.quality)}</b></div>}
                {hard && <div className="today-guide">{stepList(describeSession(cur.quality, { ...hp, easyPace: insights.summary.easyPace, easyPaceMinKm: paceE, km: v }))}</div>}
                {easy && <div className="today-sub">{describeEasy({ km: v, ...hp, easyPace: insights.summary.easyPace })}</div>}
                {ev && <div className="today-sub"><b>{[ev.kind === "walk" ? t("Gang") : t("Løb"), ev.start ? t("start {time}", { time: ev.start }) : null, ev.hours ? `${ev.hoursEst ? "~" : ""}${t("{h} timer", { h: fmtHours(ev.hours) })}` : null].filter(Boolean).join(" · ")}</b></div>}
                {ev && ev.result && <div className="today-ran">✓ {t("Gennemført")}: {[ev.result.km ? `${ev.result.km} km` : null, ev.result.total || null, ev.result.ascent ? `${ev.result.ascent} m+` : null, ev.result.avgHR ? `${t("puls")} ${ev.result.avgHR}` : null].filter(Boolean).join(" · ")}</div>}
                {ev && (ev.note || !ev.done) && <div className="today-sub">{ev.note || (ev.kind === "walk" ? t("Spis fra første time, drik før du er tørstig, og tjek fødderne ved hver post. Eventet erstatter planens tur i dag.") : t("Start roligt, gå de stejle stigninger, og spis fra minut 30. Eventet erstatter planens tur i dag."))}</div>}
                {ev && (ev.hours || 0) > 6 && <div className="today-sub muted">{t("Over 6 timer: næste uge er sat til restitution.")}</div>}
                {raceDay && <div className="today-sub">{t("Start absurd roligt, gå hver stigning, spis fra minut 30. Ingen nye sko, intet nyt mad.")}</div>}
                {long && !raceDay && <div className="today-sub">{describeLong({ km: v, carbs, ...hp, phase: cur.phase })}</div>}
                {long && !raceDay && !(ran > 0) && (() => { const l = longRunPlan({ km: v, easyPaceMinKm: insights.summary.easyPaceMinKm, phase: cur.phase, raceKm: p.raceKm, raceVert: p.raceVert }); return l ? <div className="today-sub fuel">{l}</div> : null; })()}
                {b2b && <div className="today-sub">{t("Back-to-back på trætte ben. Puls under {hr}. {carbs} g kulhydrat/t.", { hr: hrCap, carbs })}</div>}
                {!v && !raceDay && !ev && lift && session && <><div className="today-sub">{session.minutes ? t("Ca. {min} min{rest}. ", { min: session.minutes, rest: session.rest ? t(", pause {rest}", { rest: session.rest }) : "" }) : ""}</div><StrengthSession session={session} rest={session.rest} compact {...liftProps} />{strengthPlan.daily.length > 0 && <div className="today-ankle">{t("Ankel:")} {strengthPlan.daily.join(" · ")}</div>}</>}
                {!v && !raceDay && !ev && lift && !session && <div className="today-sub">{strengthPlan.note || t("Styrkedag. Kort og tungt, ingen løb.")}</div>}
                {!v && !lift && !raceDay && !ev && !sickNow && <div className="today-sub">{t("Hviledag. Sov, spis, gå en tur.")}</div>}
                {sickNow && <div className="today-sub sick-note"><b>{t("Syg, dag {n}", { n: sickSt.day })}</b> · {t("Kun ondt i halsen eller snot og ingen feber: en rolig gåtur er fint. Feber, ømme muskler, hoste eller tryk i brystet: hvil helt. Varer det over en uge, så tal med din læge.")}</div>}
                {!v && !lift && !raceDay && !ev && tomorrow && <div className="today-sub muted">{t("I morgen: {what}", { what: tomorrow })}</div>}
                {adjRow && !showOriginal && adjRow.adjusted.original[ti] !== v && <div className="today-sub" style={{ color: "var(--amber)" }}>{adjRow.adjusted.label}. {t("Original:")} {adjRow.adjusted.original[ti] || t("hvile")}{adjRow.adjusted.original[ti] ? " km" : ""}.</div>}
                {v > 0 && p.injury === "injured" && cur.phase === "Genopbygning" && <div className="today-sub" style={{ color: "var(--amber)" }}>{t("Skadesfase: {quality}. Stop ved smerte, der ændrer skridtet.", { quality: sessionName(cur.quality) })}</div>}
                {v > 0 && lift && session && <div className="today-also"><b>{t("+ {name} i dag efter løbet:", { name: session.name })}</b><ul>{session.exercises.map((e, k) => <li key={k}>{e.label || e.name}</li>)}</ul>{liftProps.onLift && <details className="ex-how lift-log"><summary>{t("Log kg")}</summary><StrengthSession session={session} compact showHow={false} {...liftProps} /></details>}</div>}
                {d.note && <div className="today-note">{d.note}</div>}
                {ran > 0 && <div className="today-ran">✓ {t("Logget")} · {ran} km{todayVert > 0 ? ` · ${todayVert} m+` : ""}{v > 0 ? ` · ${t("planen sagde {km} km", { km: v })}` : lift ? ` · ${t("planen havde {name}", { name: liftName(ti) })}` : ` · ${t("planen havde hvile")}`}{v > 0 && ran > v * 1.4 ? `. ${t("Planens tal er et loft, ikke et gulv.")}` : ""}</div>}
                {todayRuns.length > 0 && (
                  <div className="quick-rpe">
                    <span>{rpeNow ? t("Føltes som RPE {n}", { n: rpeNow }) : t("Hvor hård føltes turen?")}</span>
                    <div className="rpe-chips" role="group" aria-label={t("Hvor hård føltes turen?")}>
                      {QUICK_RPE.map(([n, label]) => <button key={n} type="button" className={rpeNow === n ? "on" : ""} aria-pressed={rpeNow === n} onClick={() => setRpeFor(todayRuns, n)}><b>{n}</b><small>{t(label)}</small></button>)}
                    </div>
                  </div>
                )}
                {didOther.length > 0 && <div className="today-ran">✓ {otherText(didOther)}{lift && !didStrength ? ` · ${t("styrken mangler stadig")}` : !lift && v > 0 && !(ran > 0) ? ` · ${t("i stedet for løbeturen")}` : ""}</div>}
                {didOther.filter((x) => isStairs(x) && !x.floors).map((x) => <FloorsEdit key={x.id} a={x} raceVert={p.raceVert} onSave={saveFloors} />)}
                {didStrength && (() => { const lifts = didOther.filter((x) => actKind(x.type) === "strength"); const rpeLift = lifts.find((x) => x.rpe)?.rpe || null; return (
                  <div className="quick-rpe">
                    <span>{rpeLift ? t("Styrken føltes som RPE {n}", { n: rpeLift }) : t("Hvor hård var styrken?")}</span>
                    <div className="rpe-chips" role="group" aria-label={t("Hvor hård var styrken?")}>
                      {QUICK_RPE.map(([n, label]) => <button key={n} type="button" className={rpeLift === n ? "on" : ""} aria-pressed={rpeLift === n} onClick={() => setRpeFor(lifts, n)}><b>{n}</b><small>{t(label)}</small></button>)}
                    </div>
                  </div>); })()}
                <div className="today-actions">
                  <button className={`btn big ${primary.quiet ? "ghost" : ""}`} type="button" onClick={() => openDay(cur.key, ti, primary.type, primary.edit)}>{primary.label}</button>
                  {secondary ? <button className="btn ghost" type="button" onClick={() => openDay(cur.key, ti, secondary.type, secondary.edit)}>{secondary.label}</button>
                    : <button className="btn ghost" type="button" onClick={() => { setView("train"); window.scrollTo(0, 0); }}>{t("Andet pas")}</button>}
                </div>
                {!sickNow && !raceDay && !ev && !didStrength && <button type="button" className="today-lift" onClick={() => { setTrainAt("lift"); setView("train"); window.scrollTo(0, 0); }}><span><b>{plannedLift ? t("Start styrken") : t("Tilføj styrke")}</b><small>{headOf(liftFrame)}</small></span><Icon name="next" size={22} /></button>}
                {sickNow ? <div className="sick-actions"><button className="btn" type="button" onClick={endSick}>{t("Jeg er rask igen")}</button><button className="linkbtn" type="button" onClick={clearSick}>{t("Fortryd")}</button></div>
                  : sickSt?.phase === "return" ? <div className="sick-actions"><button className="linkbtn" type="button" onClick={clearSick}>{t("Afslut den rolige start")}</button></div>
                  : !raceDay && !ev && <div className="sick-actions"><button className="linkbtn" type="button" onClick={startSick}>{t("Syg? Sæt planen på pause")}</button></div>}
                {dayEdit?.key === cur.key && dayEdit.i === ti && renderDayForm(v)}
              </section>
              {shareMsg && <div className="advice">{shareMsg}</div>}
              <NutritionCard targets={todayNut.targets} meals={todayNut.meals} onMore={() => setMealShift((n) => n + 1)} onSetup={+p.weight > 0 && +p.height > 0 && +p.age > 0 ? null : () => { setView("more"); setOpenMore("dig"); }} />
              </div>

              <div className="today-b">
              <section className="panel week-panel">
                <div className="panel-head"><h2>{t("Ugen")}</h2>{mode === "strength" ? <span className="panel-num"><b>{liftsDone}</b> / {tn(liftDays.length, "1 styrkepas", "{n} styrkepas")}</span> : <span className="panel-num"><b>{curLog.km || 0}</b> / {cur.km} km{effTag(curLog)}</span>}</div>
                <span className="meta-chip plain"><i className="phase-dot" style={{ background: PH[cur.phase] }} />{weekOf(cur)} · {t(cur.phaseLabel || cur.phase)}{cur.deload && cur.phase !== "Nedtrapning" ? ` · ${t("let uge")}` : ""}</span>
                <div className="progress"><span style={{ width: `${pct}%` }} /></div>
                <div className="thisweek mini">
                  {cur.days.map((w, i) => (
                    <div key={i} className={`k-${cur.events?.[i] ? "race" : i === cur.longDay && w > 0 ? "long" : i === cur.qDay && w > 0 ? "hard" : w > 0 ? "easy" : liftDays.includes(i) ? "lift" : "rest"} ${dayKm[i] > 0 && w > 0 && dayKm[i] >= w * 0.9 ? "done" : dayKm[i] > 0 ? "part" : ""} ${i === ti ? "now" : ""} ${isEditing(cur.key, i) && i !== ti ? "edit" : ""}`} onClick={() => (i === ti ? openDay(cur.key, ti) : openDay(cur.key, i))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }} role="button" tabIndex={0} title={tapTitle(cur.key, i)}>
                      <small>{DAYS[i]}</small><b>{cur.events?.[i] ? "★" : w || (liftDays.includes(i) ? (plan.coach ? liftShort(i) : "S") : "–")}</b>{(() => { const other = (otherByDay[ymd(addDays(parseLocal(cur.key), i))] || []).length > 0; return dayKm[i] > 0 ? <small className="ran">{dayKm[i]}{other ? " ✓" : ""}</small> : other ? <small className="ran">✓</small> : null; })()}
                    </div>
                  ))}
                </div>
                <div className="weekfields four">
                  <label>{t("Ugens RPE")}{logCell(cur.key, "rpe")}</label><label>{t("Hvilepuls")}{logCell(cur.key, "hr")}{todayVal("hr")}</label><label>{t("Søvn t")}{logCell(cur.key, "sleep")}{todayVal("sleep")}</label><label>{t("Vægt")}{logCell(cur.key, "wt")}</label>
                </div>
                {rpeNote(cur.key)}
                {dayEdit?.key === cur.key && dayEdit.i !== ti && renderDayForm(cur.days[dayEdit.i])}
                <div className={`advice ${warn ? "warn" : ""}`}>{advice}</div>
                {hrWatch && <div className="advice amber">{t("Hvilepuls {hr} er {d} over din normal ({n}): hold igen og sov mere. Ved +7 skæres ugen ned.", { hr: hrNow, d: hrNow - restNormal, n: restNormal })}</div>}
                {sendBox(cur)}
                {shareMsg && <div className="advice">{shareMsg}</div>}
                <div className="panel-foot">
                  <button type="button" className="btn ghost small send-btn" onClick={() => sendWeek(cur)}>{t("Send til træner")}</button>
                  <button type="button" className="btn ghost small" onClick={doShareWeek}>{t("Del ugen")}</button>
                </div>
              </section>
              </div>

            </>
          );
        })()}

        {view === "coach" && (
        <section className="stack">
          <h1 className="screen-title">{t("Træner")}</h1>
          {lastRow && (lastLog?.km > 0 || lastLog?.xn > 0 || lastLog?.xmin > 0 || review?.week === lastKey) && (
          <div className="panel review" id="review">
            <div className="panel-head"><h2>{t("Ugens gennemgang")}</h2><span className="muted">{t("uge {i}", { i: lastRow.i })} · {fmtRange(lastRow.wkStart, addDays(lastRow.wkStart, 6))}</span></div>
            {review?.week === lastKey ? <>
              <p className="review-text">{review.text}</p>
              <button type="button" className="linkbtn" onClick={askReview} disabled={reviewing || coachBusy}>{reviewing ? t("Ser på ugen…") : t("Lav en ny")}</button>
            </> : <>
              <p className="muted">{t("AI-træneren ser på sidste uge: hvad gik godt, hvad skal justeres, og ét fokus for denne uge.")}</p>
              <button type="button" className="btn ghost" onClick={askReview} disabled={reviewing || coachBusy}>{reviewing ? t("Ser på ugen…") : t("Få ugens gennemgang")}</button>
            </>}
          </div>)}
          <div className="panel coach-grid">
            <div>
            <h2 className="sub">{t("Det appen har lært om dig")}</h2>
            <div className="findings">
              {(showAllFindings ? insights.findings : insights.findings.slice(0, 3)).map((f) => (
                <div key={f.id} className={`finding ${f.level}`}>
                  <span>{f.text}</span>
                  {f.action && <button type="button" className="btn ghost" onClick={() => applyInsight(f)}>{f.action.label}</button>}
                </div>
              ))}
            </div>
            {insights.findings.length > 3 && <button type="button" className="linkbtn" onClick={() => setShowAllFindings((v) => !v)}>{showAllFindings ? t("Vis færre") : t("Vis alle {n}", { n: insights.findings.length })}</button>}
            {!plan.coach && mode !== "strength" && (<>
            <h2 className="sub">{t("Lad AI-træneren foreslå en plan")}</h2>
            <p className="muted">{t("Foreslår top, niveau, løbedage og lang tur ud fra dine tal. Intet ændres, før du trykker Anvend.")}</p>
            {!proposal && <button className="btn ghost" type="button" onClick={askForPlan} disabled={proposing || coachBusy}>{proposing ? t("Regner…") : t("Foreslå plan ud fra mine tal")}</button>}
            {proposal && (
              <div className="proposal">
                {proposal.diff.length ? (
                  <table><tbody>{proposal.diff.map((d) => <tr key={d.k}><td>{d.label}</td><td className="num"><span className="muted">{d.from}</span> → <b>{d.to}</b></td></tr>)}</tbody></table>
                ) : <div className="muted">{t("Træneren vil ikke ændre noget: tallene passer til din plan.")}</div>}
                {proposal.note && <p style={{ margin: "10px 0 0" }}>{proposal.note}</p>}
                <div className="import-row" style={{ marginTop: 10 }}>
                  {proposal.diff.length > 0 && <button className="btn" type="button" onClick={applyProposal}>{t("Anvend")}</button>}
                  <button className="btn ghost" type="button" onClick={() => setProposal(null)}>{proposal.diff.length ? t("Afvis") : t("Luk")}</button>
                </div>
              </div>
            )}
            </>)}
            </div>
            <div>
            <h2 className="sub">{t("Spørg AI-træneren")}</h2>
            <div className={`chat ${chat.length || coachBusy ? "" : "empty"}`} ref={chatRef} aria-live="polite">
              {chat.map((m, i) => <div key={m.at + "-" + i} className={`msg ${m.role}`}>{m.text}</div>)}
              {coachBusy && <div className="msg assistant muted">{t("Tænker…")}</div>}
            </div>
            {coachErr && <div className="advice warn">{coachErr.text}{coachErr.login && <> <button className="linkbtn" type="button" onClick={() => { setView("more"); setOpenMore("konto"); }}>{t("Log ind")}</button></>}</div>}
            {!coachBusy && <div className="chips ask-chips">{suggested.map((q) => <button key={q} type="button" onClick={() => ask(q)}>{q}</button>)}</div>}
            <form className="chatform composer" onSubmit={(e) => { e.preventDefault(); ask(); }}>
              <textarea ref={coachQRef} rows={1} aria-label={t("Spørg AI-træneren")} value={coachQ} maxLength={800} disabled={coachBusy} placeholder={t("Skriv til træneren …")}
                onChange={(e) => { setCoachQ(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`; }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }} />
              <button className="btn" type="submit" disabled={coachBusy || !coachQ.trim()}>{t("Send")}</button>
            </form>
            <p className="foot" style={{ marginTop: 8 }}>{t("Dine tal, aldrig dit navn. Samtalen bliver på enheden.")}{chat.length > 0 && <> · <button className="linkbtn" type="button" onClick={() => { setChat([]); saveChat([]); setCoachErr(null); }}>{t("Ryd samtalen")}</button></>}</p>
            </div>
          </div>
        </section>
        )}

        {view === "more" && (
        <aside className="stack">
          <h1 className="screen-title">{t("Indstillinger")}</h1>
          {syncEnabled && (
            <details className="panel acc" id="konto" open={openMore === "konto" || (syncEnabled && !user)}>
              <summary><h2>{t("Konto")}</h2>{user ? <span className="acc-sum">{user.email}</span> : null}<span className="chev" aria-hidden="true">›</span></summary>
              {!syncEnabled ? (
                <div className="muted">{t("Login er ikke sat op endnu. Alt gemmes lokalt på denne enhed. Se README for opsætning af Supabase.")}</div>
              ) : user ? (
                <>
                  <div>{t("Logget ind som")} <b>{user.email}</b></div>
                  <div className="muted" style={{ margin: "6px 0 10px" }}>{syncMsg || t("Dine indstillinger, log og ture gemmes i skyen og følger med på alle dine enheder.")}</div>
                  <button className="btn ghost" type="button" onClick={logout}>{t("Log ud")}</button>
                  <h3 className="sub">{t("Inviter en ven")}</h3>
                  <p className="muted">{t("Din ven får en mail med et link, der opretter kontoen. Ingen adgangskode, bare et tryk.")}</p>
                  <form className="chatform" onSubmit={invite}>
                    <input type="email" required autoComplete="off" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder={t("ven@eksempel.dk")} disabled={inviting} />
                    <button className="btn" type="submit" disabled={inviting || !inviteEmail.trim()}>{inviting ? t("Sender…") : t("Inviter")}</button>
                  </form>
                  {inviteMsg && <div className={`advice ${inviteMsg.warn ? "warn" : ""}`}>{inviteMsg.text}</div>}
                  <h3 className="sub">{t("Slet konto")}</h3>
                  {!delAcc.ask ? <>
                    <p className="muted">{t("Sletter din konto, alt der er gemt i skyen, og forbindelserne til Strava og Garmin. Kan ikke fortrydes.")}</p>
                    <button className="btn ghost danger" type="button" onClick={() => setDelAcc({ ask: true, busy: false, msg: null })}>{t("Slet min konto")}</button>
                  </> : <div className="advice warn del-acc">
                    <p>{t("Er du sikker? Konto, indstillinger, log, ture og forbindelserne til Strava og Garmin slettes for altid.")}</p>
                    <div className="import-row">
                      <button className="btn danger" type="button" disabled={delAcc.busy} onClick={deleteAccount}>{delAcc.busy ? t("Sletter…") : t("Ja, slet min konto")}</button>
                      <button className="btn ghost" type="button" disabled={delAcc.busy} onClick={() => setDelAcc({ ask: false, busy: false, msg: null })}>{t("Fortryd")}</button>
                    </div>
                    {delAcc.msg && <p className="del-err">{delAcc.msg}</p>}
                  </div>}
                </>
              ) : (
                <div>
                  <div className="muted" style={{ marginBottom: 6 }}>{t("Log ind for at gemme indstillinger, log og ture, så de følger med på alle dine enheder.")}</div>
                  {loginForm}
                </div>
              )}
            </details>
          )}

          <div className="group-label">{t("Din plan")}</div>
          <details className="panel acc" id="mode" open={openMore === "mode"}>
            <summary><h2>{t("Træningsform")}</h2><span className="acc-sum">{plan.coach ? t("trænerplan") : t(MODES.find(([k]) => k === mode)[1])}</span><span className="chev" aria-hidden="true">›</span></summary>
            {plan.coach && <div className="muted" style={{ marginTop: 10 }}>{t("Du følger trænerplanen. Vælger du en anden træningsform, slås den fra; du kan slå den til igen under Start.")}</div>}
            <div className="ob-cards mode-cards" style={{ marginTop: 10 }}>{MODES.map(([k, n, s]) => <button key={k} type="button" className={!plan.coach && mode === k ? "on" : ""} aria-pressed={!plan.coach && mode === k} onClick={() => chooseMode(k)}><b>{t(n)}</b><span>{t(s)}</span></button>)}</div>
            {!plan.coach && mode === "race" && !p.raceDate && <div className="advice warn">{t("Vælg dit løb under Løbet, så planen ender på løbsdagen.")}</div>}
            {!plan.coach && mode === "hybrid" && <div className="muted" style={{ marginTop: 8 }}>{p.raceDate ? t("Med løbsdatoen bygger planen frem mod løbet. Fjern datoen under Løbet for en løbende plan.") : t("Uden løbsdato kører planen i 4-ugers blokke. Sæt en dato under Løbet for at bygge mod et løb.")}</div>}
          </details>
          <details className="panel acc">
            <summary><h2>{t("Start")}</h2><span className="acc-sum">{plan.coach ? t("trænerplan") : fmt(startD)}</span><span className="chev" aria-hidden="true">›</span></summary>
            {coachAvailable && <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={p.coachMode === true} onChange={(e) => setP({ ...p, coachMode: e.target.checked, coachAvailable: true })} /> {t("Trænerplan – brug trænerens uger som de er")}</label>}
            {plan.coach ? <div className="muted" style={{ margin: "6px 0 4px" }}>{t("Uge 1 starter {start} · løbet {race}", { start: fmt(plan.rows[0].wkStart), race: p.raceDate ? fmt(parseLocal(p.raceDate)) : "–" })}</div> : <>
            <label>{t("Startdato (planen begynder mandag i den uge)")}
              <input type="date" value={p.startDate} max={p.raceDate} onChange={(e) => setStart(e.target.value)} />
            </label>
            <div className="quick">
              <button className={p.startDate === todayKey ? "on" : ""} onClick={() => setStart(todayKey)}>{t("Denne uge")}</button>
              <button onClick={() => setStart(ymd(addDays(thisMonday(), 7)))}>{t("Næste uge")}</button>
            </div>
            </>}
          </details>

          <details className="panel acc" open={!!planMsg}>
            <summary><h2>{t("Trænerplan")}</h2><span className="acc-sum">{!coachAvailable ? t("ingen") : (CP.version || t("indbygget")).split(" — ")[0]}{p.coachPlan?.importedAt ? ` · ${fmt(new Date(p.coachPlan.importedAt))}` : ""}</span><span className="chev" aria-hidden="true">›</span></summary>
            {coachAvailable && <dl className="plan-meta">
              <div><dt>{t("Version")}</dt><dd>{CP.version || t("indbygget (ingen version)")}</dd></div>
              <div><dt>{t("Importeret")}</dt><dd>{p.coachPlan?.importedAt ? `${new Date(p.coachPlan.importedAt).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · ${p.coachPlan.fileName || ""}` : t("ikke importeret – appens egen fil")}</dd></div>
            </dl>}
            <p className="muted">{t("Importér trænerens coach-plan.json eller Excel. Kun planens uger skiftes ud – loggen røres ikke.")}</p>
            <div className="import-row">
              <input ref={planFileRef} type="file" onChange={importPlan} aria-label={t("Importér trænerplan")} />
              {p.coachPlan && <button className="btn ghost" type="button" onClick={resetPlan}>{t("Brug den indbyggede plan")}</button>}
            </div>
            {planMsg && <div className={`advice ${planMsg.warn ? "warn" : ""}`}>{planMsg.text}</div>}
          </details>
          <details className="panel acc" id="dig" open={openMore === "dig"}>
            <summary><h2>{t("Dig")}</h2><span className="acc-sum">{[p.age ? t("{n} år", { n: p.age }) : null, p.weight ? `${p.weight} kg` : null, p.restHR ? t("hvilepuls {n}", { n: p.restHR }) : null].filter(Boolean).join(" · ")}</span><span className="chev" aria-hidden="true">›</span></summary>
            <div className="row2">
              <label>{t("Alder")}<input type="number" inputMode="numeric" value={p.age} onChange={set("age")} /></label>
              <label>{t("Vægt (kg)")}<input type="number" inputMode="decimal" value={p.weight} onChange={set("weight")} /></label>
              <label>{t("Højde (cm)")}<input type="number" inputMode="numeric" value={p.height} onChange={set("height")} /></label>
              <label>{t("Hvilepuls")}<input type="number" inputMode="numeric" value={p.restHR} onChange={set("restHR")} /></label>
              <label>{t("Makspuls")}<input type="number" inputMode="numeric" value={p.maxHR || ""} onChange={set("maxHR")} placeholder={t("tom = estimat")} /></label>
              <label>{t("VO2 max fra uret")}<input type="number" inputMode="decimal" step="0.1" min="20" max="90" value={vo2Text ?? (latestVo2 ?? "")} onChange={(e) => setVo2(e.target.value)} onBlur={() => setVo2Text(null)} placeholder={t("tom = estimat")} /></label>
              <label>{t("Km/uge nu")}<input type="number" inputMode="numeric" value={p.currentKm} onChange={set("currentKm")} /></label>
            </div>
            <div className="row2">
              <label>{t("Køn")}<select value={p.sex} onChange={(e) => setP({ ...p, sex: e.target.value })}><option value="m">{t("Mand")}</option><option value="f">{t("Kvinde")}</option><option value="x">{t("Andet")}</option></select></label>
              <label>{t("Uger uden løb for nylig")}
                <select value={p.breakWeeks} onChange={(e) => setP({ ...p, breakWeeks: +e.target.value })}>
                  <option value={0}>{t("Ingen pause")}</option><option value={1}>{t("1 uge")}</option><option value={2}>{t("2 uger")}</option><option value={4}>{t("4+ uger")}</option>
                </select>
              </label>
            </div>
            <label>{t("Form og erfaring")}
              <select value={p.level} onChange={(e) => setP({ ...p, level: +e.target.value })}>{LEVELS_T.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
            <div className="row2" style={{ marginTop: 8 }}>
              <label>{t("Krop")}<select value={p.injury || "none"} onChange={(e) => setP({ ...p, injury: e.target.value })}>{INJURY.map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></label>
              {(p.injury || "none") !== "none" && <label>{t("Hvor")}<select value={p.injuryArea || ""} onChange={(e) => setP({ ...p, injuryArea: e.target.value })}><option value="">{t("Vælg")}</option>{AREAS.map((x) => <option key={x} value={x}>{t(x)}</option>)}</select></label>}
            </div>
          </details>

          {(plan.coach || mode === "race" || mode === "hybrid") && <details className="panel acc" id="race">
            <summary><h2>{t("Løbet")}</h2><span className="acc-sum">{p.raceKm ? `${p.raceKm} km` : ""}{p.raceDate ? ` · ${fmt(parseLocal(p.raceDate))}` : ""}</span><span className="chev" aria-hidden="true">›</span></summary>
            <label>{t("Navn")}<input value={p.raceName} onChange={set("raceName")} /></label>
            <div className="row2">
              <label>{t("Løbsdato")}<input type="date" value={p.raceDate} min={p.startDate} onChange={set("raceDate")} /></label>
              <label>{t("Distance (km)")}<input type="number" inputMode="decimal" value={p.raceKm} onChange={set("raceKm")} /></label>
              <label>{t("Højdemeter")}<input type="number" inputMode="numeric" value={p.raceVert} onChange={set("raceVert")} /></label>
            </div>
          </details>}

          <details className="panel acc">
            <summary><h2>{t("Din hverdag")}</h2><span className="acc-sum">{plan.coach ? t("tid og noter pr. dag") : t("{n} løbedage", { n: p.maxRunDays })}</span><span className="chev" aria-hidden="true">›</span></summary>
            {!plan.coach && mode !== "strength" && <div className="row2">
              <label>{t("Løbedage om ugen (inkl. lang tur)")}<select value={p.maxRunDays} onChange={(e) => setP({ ...p, maxRunDays: +e.target.value })}>{[2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{t("{n} dage", { n })}</option>)}</select></label>
            </div>}
            {plan.coach && <div className="muted" style={{ marginTop: 10 }}>{t("Trænerplanen bestemmer dagene: styrke {lift} · hård {hard} · lang {long}.", { lift: liftDays.map((i) => dayLow(i)).join(" + "), hard: dayLow(CP.week.qualityDay), long: dayLow(CP.week.longDay) })}</div>}
            {(
              <div style={{ marginTop: 8 }}>
                {!plan.coach && <label className="check"><input type="checkbox" checked={!!p.altWeeks} onChange={(e) => setP({ ...p, altWeeks: e.target.checked })} /> {t("Deleordning – ugerne skifter (uge A / uge B)")}</label>}
                {p.altWeeks && <label style={{ marginTop: 6 }}>{t("Første uge A starter mandag")}<input type="date" value={p.altStart} onChange={(e) => { if (e.target.value) setP({ ...p, altStart: ymd(mondayOf(parseLocal(e.target.value))) }); }} /></label>}
              </div>
            )}
            {p.altWeeks && <div className="tabs" style={{ margin: "10px 0 6px" }}>{["A", "B"].map((k) => <button key={k} className={schedTab === k ? "on" : ""} onClick={() => setSchedTab(k)}>{t("Uge {k}", { k })}{k === curSchedLabel ? ` · ${t("nu")}` : ""}</button>)}</div>}
            <div className="muted" style={{ margin: "8px 0 4px" }}>{plan.coach ? t("Tidspunkt og noter pr. dag:") : t("Tid pr. dag: kort = under 45 min · normal = 1–1½ time · lang = 2 timer eller mere.")}</div>
            <div className="sched">
              {DAYS.map((d, i) => {
                const row = sched[i] || day("none");
                return (
                  <div key={d} className={`sched-row ${!plan.coach && row.avail === "none" ? "off" : ""} ${plan.coach ? "coach" : ""}`}>
                    <b>{d}</b>
                    {!plan.coach && <select aria-label={`${d} – ${t("tid")}`} value={row.avail} onChange={(e) => setDay(i, { avail: e.target.value })}>{AVAIL_T.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
                    <select aria-label={`${d} – ${t("tidspunkt")}`} value={row.time} onChange={(e) => setDay(i, { time: e.target.value })} disabled={!plan.coach && row.avail === "none"}>{TIMES_T.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <input aria-label={`${d} – ${t("note")}`} value={row.note} placeholder={i === 2 ? t("fx hente børn 15.30") : i === 5 ? t("fx børn hos den anden") : t("note")} maxLength={40} onChange={(e) => setDay(i, { note: e.target.value })} />
                  </div>
                );
              })}
            </div>
            {!plan.coach && <>
            <label>{t("Styrkedage")}</label>
            <div className="days">{DAYS.map((d, i) => <button key={d} className={p.liftDays.includes(i) ? "on" : ""} aria-pressed={p.liftDays.includes(i)} onClick={() => toggle("liftDays", i)}>{d}</button>)}</div>
            {mode !== "strength" && <div className="row2">
              <label>{t("Hård dag (ønsket)")}<select value={p.qualityDay} onChange={(e) => setP({ ...p, qualityDay: +e.target.value })}>{DAYS.map((d, i) => <option key={d} value={i} disabled={(AV[sched[i]?.avail] ?? 0) < 2}>{d}</option>)}</select></label>
              <label>{t("Lang tur (ønsket)")}<select value={p.longDay} onChange={(e) => setP({ ...p, longDay: +e.target.value })}>{DAYS.map((d, i) => <option key={d} value={i} disabled={(AV[sched[i]?.avail] ?? 0) < 3}>{d}</option>)}</select></label>
            </div>}
            </>}
          </details>
          <details className="panel acc" id="strength" open={openMore === "strength"}>
            <summary><h2>{t("Styrke")}</h2><span className="acc-sum">{liftDays.length ? liftDays.map((i) => DAYS[i]).join(" + ") : t("ingen")}</span><span className="chev" aria-hidden="true">›</span></summary>
            {plan.coach ? <div className="muted" style={{ marginTop: 10 }}>{t("Trænerplanen bestemmer styrken. Træningsform vælges, når du bruger appens egen plan.")}</div> : (
              <>
                <label>{t("Hvad vil du med kroppen?")}</label>
                <div className="chips" style={{ marginTop: 6 }}>{BODY.map(([k, n]) => <button key={k} type="button" className={(p.body || "keep") === k ? "on" : ""} onClick={() => setP({ ...p, body: k })}>{t(n)}</button>)}</div>
                <div className="muted" style={{ margin: "6px 0 10px" }}>{t(BODY.find(([k]) => k === (p.body || "keep"))?.[2])}</div>
                <div className="row2">
                  <label>{t("Udstyr")}<select value={p.gear || "home"} onChange={(e) => setP({ ...p, gear: e.target.value })}>{GEAR.map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></label>
                  <label>{t("Styrkedage")}<div className="muted" style={{ marginTop: 10 }}>{liftDays.length ? liftDays.map((i) => DAYS[i]).join(", ") : t("ingen")} · {t('ret under "Din hverdag"')}</div></label>
                </div>
              </>
            )}
            <p className="muted">{strengthPlan.note}{!plan.coach ? ` ${t("Dosis følger fasen: nu {phase}{deload}.", { phase: t(cur.phaseLabel || cur.phase).toLowerCase(), deload: cur.deload ? `, ${t("let uge")}` : "" })}` : ""}</p>
            {strengthPlan.sessions.map((x, i) => <StrengthSession key={x.key} session={{ ...x, name: `${x.name}${liftDays[i] != null ? " · " + dayLow(liftDays[i]) : ""}` }} rest={x.rest} />)}
            <div className="tips"><div><b>{t("Ankel · hver dag")}</b><span>{strengthPlan.daily.join(" · ")}</span></div></div>
          </details>
          <div className="group-label">{t("Data")}</div>
          {renderSources()}
          <details className="panel acc">
            <summary><h2>{t("Eksportér")}</h2><span className="acc-sum">{t("CSV til regneark eller træner")}</span><span className="chev" aria-hidden="true">›</span></summary>
            <p className="muted">{t("To filer, lavet på telefonen: loggen uge for uge, og alle ture og pas. Åbner direkte i Excel og Numbers.")}</p>
            <div className="import-row">
              <button className="btn ghost" type="button" onClick={() => downloadText(logToCSV(log), `ultraplan-log-${todayStr}.csv`)}>{t("Loggen (CSV)")}</button>
              <button className="btn ghost" type="button" onClick={() => downloadText(actsToCSV(acts), `ultraplan-ture-${todayStr}.csv`)}>{t("Ture og pas (CSV)")}</button>
            </div>
          </details>
          <details className="panel acc">
            <summary><h2>{t("Nulstil")}</h2><span className="chev" aria-hidden="true">›</span></summary>
            <div className="reset-list">
              <div><b>{t("Svar på spørgsmålene igen")}</b><span>{t("Dine nuværende svar er udfyldt på forhånd. Log og ture bevares.")}</span><button className="btn ghost" type="button" onClick={() => setP({ ...p, onboarded: false, rerun: true })}>{t("Kør spørgeskemaet igen")}</button></div>
              <div><b>{t("Nulstil indstillinger")}</b><span>{t("Profil, løb, hverdag og kost slettes, og du starter forfra i spørgeskemaet. Log og ture bevares.")}</span><button className="btn ghost" type="button" onClick={() => { if (confirm(t("Nulstil alle indstillinger? Din log og dine ture bevares."))) setP({ ...DEFAULT, v: PROFILE_VERSION, onboarded: false }); }}>{t("Nulstil indstillinger")}</button></div>
              <div><b>{t("Slet historik")}</b><span>{t("Alle ture, loggen, hvilepuls og søvn slettes – også i skyen. Ture fra før i dag hentes ikke igen fra Strava, Garmin eller filer. Indstillinger og plan bevares.")}</span><button className="btn ghost danger" type="button" onClick={deleteHistory}>{t("Slet historik")}</button></div>
              {p.removed && Object.keys(p.removed).length > 0 && <div><b>{tn(Object.keys(p.removed).length, "1 slettet tur hentes ikke igen", "{n} slettede ture hentes ikke igen")}</b><span>{t("Ture fra Strava, Garmin eller filer, som du har slettet, bliver væk ved næste synk. Slå det fra for at hente dem igen.")}</span><button className="btn ghost" type="button" onClick={() => setP((prev) => { const { removed: _r, ...rest } = prev; return rest; })}>{t("Hent slettede ture igen")}</button></div>}
              {p.historyFrom && <div><b>{t("Historik fra {date}", { date: fmt(parseLocal(p.historyFrom)) })}</b><span>{t("Ture fra før denne dag hentes ikke. Slå det fra, hvis du vil hente ældre ture igen (fx en fil eller en fuld synk).")}</span><button className="btn ghost" type="button" onClick={() => setP((prev) => { const { historyFrom: _h, ...rest } = prev; return rest; })}>{t("Tillad ældre ture igen")}</button></div>}
              <div><b>{t("Slet alt")}</b><span>{t("Indstillinger, log og alle ture slettes, også i skyen, hvis du er logget ind. Kan ikke fortrydes.")}</span><button className="btn ghost danger" type="button" onClick={() => { if (confirm(t("Slet ALT – indstillinger, log og ture? Kan ikke fortrydes."))) { const keep = { historyFrom: todayStr, ...(p.coachAvailable || p.coachMode === true ? { coachAvailable: true } : {}) }; pRef.current = { ...pRef.current, ...keep }; saveActs({}); saveLog({}); setP({ ...DEFAULT, v: PROFILE_VERSION, onboarded: false, ...keep }); } }}>{t("Slet alt")}</button></div>
            </div>
          </details>
        </aside>
        )}

        {view === "train" && <ErrorBoundary area="train"><Suspense fallback={null}><Train acts={acts} p={p} today={todayStr} ses={ses} setSes={setSes} planned={plannedLift} setProfile={setP} fr={liftFrame} form={dagsform} gear={p.gear || (plan.coach ? "gym" : "home")} week={cur.i} askAI={askWorkout} at={trainAt} onAt={() => setTrainAt(null)} onLogin={() => { setView("more"); setOpenMore("konto"); window.scrollTo(0, 0); }}
          onSaveAct={(act, was) => { const base = was ? Object.fromEntries(Object.entries(acts).filter(([id]) => id !== was)) : acts; const { next } = mergeActivities(base, [act]); saveActs(next); applyActivities(next, p.includeHikes); }} onRemoveAct={removeActivity} onFloors={saveFloors} /></Suspense></ErrorBoundary>}
        {(view === "overblik" || view === "log") && (
          <section className="stack dash">
            <h1 className="screen-title" style={{ margin: 0 }}>{t("Fremgang")}</h1>
            <div className="seg" role="tablist">{[["overblik", "Overblik"], ["log", "Log"]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? "on" : ""} onClick={() => { setView(k); window.scrollTo(0, 0); }}>{t(l)}</button>)}</div>
            {emptyCard}
            {view === "log" ? renderLog() : <ErrorBoundary area="overblik"><Suspense fallback={null}><Dashboard hasRace={hasRace} strengthWeek={mode === "strength" ? { done: liftsDone, n: liftDays.length } : null} plan={plan} cur={cur} log={log} acts={acts} p={p} acwrFor={acwrFor} insights={insights} liftDays={liftDays} todayKey={todayKey} includeHikes={!!p.includeHikes} fitness={fitness} onRaceDay={goRaceDay} maxHR={maxHR} /></Suspense></ErrorBoundary>}
          </section>
        )}
        <section className="stack">
          {view === "plan" && (<>
          <h1 className="screen-title">{t("Plan")}</h1>
          <div className="panel">
            <div className="panel-head"><h2>{weekOf(cur)}</h2>{mode === "strength" ? <span className="panel-num"><b>{liftsDone}</b> / {tn(liftDays.length, "1 styrkepas", "{n} styrkepas")}</span> : <span className="panel-num"><b>{curLog.km || 0}</b> / {cur.km} km{effTag(curLog)}</span>}</div>
            <div className="meta-chips" style={{ marginBottom: 6 }}>
              <span className="meta-chip">{fmt(cur.wkStart)}–{fmt(addDays(cur.wkStart, 6))}</span>
              <span className="meta-chip"><i className="phase-dot" style={{ background: PH[cur.phase] }} />{t(cur.phaseLabel || cur.phase)}{cur.deload && cur.phase !== "Nedtrapning" ? ` · ${t("let uge")}` : ""}</span>
              {cur.schedLabel && <span className="meta-chip">{t("skema {k}", { k: cur.schedLabel })}</span>}
            </div>
            {coachOfferBox}
            {adjRow && (
              <div className="adj-badge">
                <span>{showOriginal ? t("Original plan · {km} km", { km: curBase.km }) : adjRow.adjusted.label}</span>
                <button type="button" className="btn ghost" onClick={() => setShowOriginal((s) => !s)}>{showOriginal ? t("Vis justeret") : t("Vis original")}</button>
              </div>
            )}
            <div className="thisweek">
              {cur.days.map((v, i) => {
                const hard = i === cur.qDay && v > 0; const long = i === cur.longDay && v > 0; const lift = liftDays.includes(i);
                const b2b = cur.sun > 0 && i === (cur.longDay + 1) % 7 && v > 0;
                const d = cur.sched[i] || {};
                const other = otherByDay[ymd(addDays(parseLocal(cur.key), i))] || [];
                return (
                  <div key={i} role="button" tabIndex={0} title={tapTitle(cur.key, i)} onClick={() => openDay(cur.key, i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDay(cur.key, i); } }}
                    className={`${long ? "long" : hard ? "hard" : lift && !v ? "lift" : ""} ${dayKm[i] || other.length ? "done" : ""} ${isEditing(cur.key, i) ? "edit" : ""}`}>
                    <small>{DAYS[i]}</small>
                    <b>{v || (lift ? (plan.coach ? liftShort(i) : "S") : "–")}</b>
                    <small>{cur.events?.[i] ? `★ ${cur.events[i].name}` : v ? (long ? t("lang") : hard ? t("hård") : b2b ? "B2B" : t("rolig")) : lift ? t("styrke") : t("hvile")}</small>
                    {v > 0 && lift && <small className="lift-tag" title={liftName(i)}>{plan.coach ? liftShort(i) : "S"}</small>}
                    {dayKm[i] > 0 && <small className="ran" title={`${dayKm[i]} km`}>✓ {dayKm[i]}</small>}
                    {other.length > 0 && <small className="ran" title={otherText(other)}>✓ {otherShort(other)}</small>}
                    {d.note && <small className="note">{d.note}</small>}
                  </div>
                );
              })}
            </div>
            {dayEdit?.key === cur.key && renderDayForm(cur.days[dayEdit.i])}
            {renderGuide(cur)}
          </div>

            <div className="panel weeks">
              <h2>{t("Alle uger")}</h2>
              {pastWeeks.length > 0 && <button type="button" className="linkbtn past-toggle" onClick={() => setShowPast((v) => !v)}>{showPast ? t("Skjul tidligere uger") : tn(pastWeeks.length, "Vis 1 tidligere uge", "Vis {n} tidligere uger")}</button>}
              <div className="weeklist">
                {[...(showPast ? pastWeeks : []), ...upcoming.slice(0, showAllWeeks ? upcoming.length : 4)].map((r) => {
                  const ran = log[r.key]?.km; const km = dayKmFor(r.key);
                  const ranCls = !ran ? "" : r.pre ? "" : ran >= r.km * 0.9 ? "ok" : r.key < todayKey ? "low" : "";
                  const openP = openPlanWeek === r.key;
                  const isCur = !r.pre && r.i === cur.i;
                  const evs = Object.entries(r.events || {}).map(([d, e]) => `★ ${e.name} ${dayLow(+d)}`).join(" · ");
                  const line2 = r.pre ? t("Før planen. Tallene er fra dit ur eller det, du har tastet.")
                    : r.recovery ? [evs, t("Restitution efter {name} · kun roligt", { name: r.recovery.after })].filter(Boolean).join(" · ")
                    : evs && !r.isRace ? [evs, r.qDay != null && r.days[r.qDay] > 0 ? `${sessionName(r.quality)} ${dayLow(r.qDay)}` : null, r.longDay != null && r.lng > 0 ? t("lang tur {km} km {day}", { km: r.lng, day: dayLow(r.longDay) }) : null].filter(Boolean).join(" · ")
                    : r.isRace ? `★ ${p.raceName || t("Løbet")} · ${p.raceKm || r.lng} km`
                    : [r.qDay != null && r.days[r.qDay] > 0 ? `${sessionName(r.quality)} ${dayLow(r.qDay)}` : mode === "strength" ? tn(liftDays.length, "1 styrkepas", "{n} styrkepas") : t("Kun roligt"), r.longDay != null && r.lng > 0 ? t("lang tur {km} km {day}", { km: r.lng, day: dayLow(r.longDay) }) : null, r.sun > 0 ? t("back-to-back {km} km", { km: r.sun }) : null].filter(Boolean).join(" · ");
                  return (
                    <div key={r.key} className={`wkcard ${openP ? "open" : ""} ${isCur ? "cur" : ""} ${r.pre ? "pre" : ""} ${r.key < todayKey && !isCur ? "past" : ""}`}>
                      <button type="button" className="wkhead" onClick={() => setOpenPlanWeek(openP ? null : r.key)} aria-expanded={openP}>
                        <span className="wknum">{r.pre ? <small>{t("{n} uger før", { n: -r.i })}</small> : <><b>{r.i}</b>{r.deload && !r.isRace ? <i title={t("let uge")}>●</i> : ""}{r.isRace ? <i className="star">★</i> : ""}</>}</span>
                        <span className="wkmain">
                          <span className="wktitle">{fmtRange(r.wkStart, addDays(r.wkStart, 6))}{r.pre ? "" : <> · <i className="phase-dot" style={{ background: PH[r.phase] }} title={t(r.phaseLabel || r.phase)} />{r.recovery ? ` ${t("restitution")}` : ""}</>}</span>
                          <span className="wksub">{line2}</span>
                          {!r.pre && <span className="wkdays hide-phone">{DAYS.map((d, i) => { const v = r.days[i]; return <span key={i} className={v ? (i === r.longDay ? "long" : i === r.qDay ? "hard" : "run") : liftDays.includes(i) ? "lift" : ""}><small>{d}</small>{v || (liftDays.includes(i) ? "S" : "–")}{km[i] > 0 && <em className={v && km[i] >= v * 0.9 ? "ok" : ""}>{km[i]}</em>}</span>; })}</span>}
                        </span>
                        <span className="wkkm">
                          {!r.pre && mode !== "strength" && <b style={r.unplaced >= 3 ? { color: "var(--amber)" } : undefined} title={r.unplaced >= 3 ? t("Planen ville gerne {target} km – hverdagen giver plads til {km}", { target: r.target, km: r.km }) : undefined}>{r.km}<small> km</small></b>}
                          {ran > 0 && <span className={`ran ${ranCls}`}>✓ {ran} km</span>}
                        </span>
                        <span className="chev" aria-hidden="true">›</span>
                      </button>
                      {openP && (
                        <div className="wkbody">
                          {!r.pre && <div className="muted" style={{ marginBottom: 8 }}>{t(r.focus)}</div>}
                          {renderDayGrid(r)}
                          {dayEdit?.key === r.key && renderDayForm(r.pre ? null : r.days[dayEdit.i])}
                          {!r.pre && renderGuide(r)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {upcoming.length > 4 && <button type="button" className="linkbtn past-toggle" onClick={() => setShowAllWeeks((v) => !v)}>{showAllWeeks ? t("Vis kun de næste 4 uger") : t("Vis alle {n} uger", { n: upcoming.length })}</button>}
            </div>
          

          <div className="panel">
            <h2>{t("Hele planen")}</h2>
            {mode === "strength" ? <p className="muted">{t("{n} styrkepas om ugen, hver 4. uge en let uge med et sæt mindre.", { n: liftDays.length })}</p> : <>
            <div className="ribbon">
              {planRows.map((r) => (
                <div key={r.i} className={r.i === cur.i ? "cur" : ""} title={t("Uge {i} · plan {km} km", { i: r.i, km: r.km }) + (log[r.key]?.km ? ` · ${t("løbet {km} km", { km: log[r.key].km })}` : "")}
                  style={{ height: `${(r.km / maxKm) * 100}%`, background: PH[r.phase], opacity: r.deload ? 0.5 : 1 }}>
                  {log[r.key]?.km > 0 && <i className="actual" style={{ height: `${Math.min(100, (log[r.key].km / Math.max(1, r.km)) * 100)}%` }} />}
                  {r.isRace && <span className="star">★</span>}
                </div>
              ))}
            </div>
            <div className="legend">{[...new Set(plan.rows.map((r) => r.phaseLabel || r.phase))].map((k) => <span key={k}><i style={{ background: PH[k] }} />{t(k)}</span>)}<span><i style={{ background: "var(--muted)", opacity: .5 }} />{t("let uge")}</span><span><i style={{ background: "rgba(255,255,255,.45)" }} />{t("løbet km")}</span></div></>}
            <div className="import-row" style={{ marginTop: 10 }}>
              <button type="button" className="btn ghost" onClick={exportICS}>{t("Læg planen i din kalender (.ics)")}</button>
            </div>
          </div>

          {hasRace && <details className="panel acc" id="raceday" open={openRace} onToggle={(e) => setOpenRace(e.target.open)}>
            <summary><h2>{t("Løbsdag")}</h2><span className="acc-sum">{t("pacing · mad · pakkeliste")}</span><span className="chev" aria-hidden="true">›</span></summary>
            {openRace && <ErrorBoundary area="raceday"><Suspense fallback={null}><RaceDay p={p} easyPace={insights.summary.easyPace} racePace={insights.summary.racePaceMinKm} raceBasis={insights.summary.racePaceBasis} onGoal={(v) => setP({ ...p, raceGoal: v })} lapPlan={plan.coach || /hammer/i.test(p.raceName || "") ? CP.lapPlan : null} /></Suspense></ErrorBoundary>}
          </details>}
          </>)}

          <div className="stack">

            {view === "more" && (
              <>
              <div className="group-label">{t("Puls og kost")}</div>
              <details className="panel acc">
                <summary><h2>{t("Pulszoner")}</h2><span className="acc-sum">{t("maks {n}", { n: maxHR })}</span><span className="chev" aria-hidden="true">›</span></summary>
                <p>{t("Makspuls brugt:")} <b>{maxHR}</b>{!p.maxHR && ` ${t("(estimat – skriv din målte ind)")}`}. {t("Hvilepuls {hr}.", { hr: p.restHR })}</p>
                <p className="muted">{karvonen(hp) ? t("Zonerne er pulsreserve (Karvonen): hvilepuls + en procent af forskellen op til makspuls ({reserve} slag). Det er det samme som Garmin og Strava med indstillingen % af pulsreserve.", { reserve: maxHR - hp.restHR }) : t("Zonerne er % af makspuls. Skriv din hvilepuls ind under Dig, så bruger appen pulsreserven (Karvonen) ligesom Garmin og Strava.")}</p>
                {(() => { const pk = hrPeak(acts, { until: todayStr }); if (!pk) return null; const higher = pk.hr > maxHR; return (
                  <div className={`hr-peak${higher || !p.maxHR ? " offer" : ""}`}>
                    <p>{t("Højeste puls målt på et løb det seneste år: {hr} ({d}).", { hr: pk.hr, d: parseLocal(pk.day).toLocaleDateString(locale(), { day: "numeric", month: "short" }) })}
                      {pk.skipped.length > 0 && ` ${tn(pk.skipped.length, "En enlig top på {hr} er sprunget over som fejlmåling.", "{n} enlige toppe (højest {hr}) er sprunget over som fejlmålinger.", { hr: pk.skipped[0].hr })}`}
                      {higher ? ` ${t("Den er over den makspuls, appen bruger, så dine zoner er sat for lavt.")}` : !p.maxHR ? ` ${t("Din rigtige makspuls er mindst så høj.")}` : ""}</p>
                    {pk.hr !== +p.maxHR && (higher || !p.maxHR) && <button type="button" className="ghost" onClick={() => setP({ ...p, maxHR: pk.hr })}>{t("Brug {hr} som makspuls", { hr: pk.hr })}</button>}
                  </div>); })()}
                <table><tbody>{zones.map(([n, lo, hi, txt]) => <tr key={n}><td><b>{n}</b></td><td className="num" style={{ whiteSpace: "nowrap" }}>{hrAt(lo, hp)}–{hrAt(hi, hp)}</td><td className="muted">{txt}</td></tr>)}</tbody></table>
              </details>
              </>
            )}

            {view === "more" && (
              <details className="panel acc">
                <summary><h2>{t("Kost")}</h2><span className="acc-sum">{t(DIETS.find(([k]) => k === (p.diet || "all"))?.[1] || "")}</span><span className="chev" aria-hidden="true">›</span></summary>
                <div className="chips" style={{ marginTop: 12 }}>{BODY.map(([k, n]) => <button key={k} type="button" className={(p.body || "keep") === k ? "on" : ""} aria-pressed={(p.body || "keep") === k} onClick={() => setP({ ...p, body: k })}>{t(n)}</button>)}</div>
                <div className="muted" style={{ margin: "6px 0 4px" }}>{t(BODY.find(([k]) => k === (p.body || "keep"))?.[2])}</div>
                <div className="row2" style={{ marginTop: 10 }}>
                  <label>{t("Kost")}<select value={p.diet || "all"} onChange={(e) => setP({ ...p, diet: e.target.value })}>{DIETS.map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></label>
                  <label>{t("Tåler ikke")}<div className="chips" style={{ marginTop: 6 }}>{INTOL.map((x) => <button key={x} type="button" className={(p.intol || []).includes(x) ? "on" : ""} onClick={() => setP({ ...p, intol: (p.intol || []).includes(x) ? p.intol.filter((y) => y !== x) : [...(p.intol || []), x] })}>{t(x)}</button>)}</div></label>
                </div>
                <p className="muted">{t("Under ture over 90 min: 40–90 g kulhydrat i timen. Dagens tal står på I dag.")}</p>
              </details>
            )}

          </div>
          {view === "more" && (
            <div className="panel setting-row" style={{ marginTop: 18 }}>
              <div><b>{t("Sprog")}</b><span className="muted">{t("Valget gemmes på denne enhed.")}</span></div>
              <LangSwitch />
            </div>
          )}
          {view === "more" && <p className="foot">{t("Planens tal er et loft, ikke et gulv. Ikke lægefaglig rådgivning.")}<br /><span>Ultraplan {__APP_VERSION__}</span></p>}
        </section>
      </main>

    </>
  );
}
