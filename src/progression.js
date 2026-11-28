/* Progression cap: a week may not jump more than 25 % above what the runner actually ran the week before.
   The ACWR rule (App.jsx) reacts AFTER a spike; this one looks forward, before the week is run.

   progressionCap → the cap, or null when the week is left alone:
   - cap = round(lastActual × 1.25), never under 30 km
   - a missed week (lastActual under half of the plan for the week being capped – sickness, travel) does not crush
     the plan: the cap is then round(average of the last three actual weeks × 1.25)
   - no running logged in the last three weeks → no cap (nothing to measure against; a runner who does not log is
     not cut to the floor); the race week is never touched (a race is a race)
   - deload and taper weeks follow the same rule: the cap only ever lowers a week, so a week already under its cap
     keeps its own km, and a "deload" that is 57 % above last week's actual km is cut like any other week
   scaleWeek → the week's days taken down to the cap, in this order:
   1. the long run and the back-to-back run, by the same share, the long run never under 70 % of its plan
      (the back-to-back run follows the same 70 % in this step)
   2. the easy days, by the same share, never under 4 km a day (a day planned shorter keeps its plan)
   3. the back-to-back run further, down to 4 km
   The hard session, event days and rest days are not touched, and no run day is removed. If the floors stop the
   week above the cap it stays there: `reached` says whether the cap was met. Pure functions. */
export const PROG = { factor: 1.25, floor: 30, missed: 0.5, longKeep: 0.7, dayMin: 4 };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/* progressionCap({ planKm, lastActual, recent, isRace })
   planKm: the plan for the week being capped; lastActual: running km of the previous completed week (null = no
   data); recent: actual km of the last three weeks, the previous week included.
   → { cap, basis: "last" | "avg3", lastActual, avg } when the week must come down, else null. */
export function progressionCap({ planKm, lastActual, recent = [], isRace = false } = {}) {
  if (isRace || !(planKm > 0) || lastActual == null || !(lastActual >= 0)) return null;
  const missed = lastActual < PROG.missed * planKm;
  if (missed && !recent.some((x) => x > 0)) return null; // three weeks with nothing logged: nothing to measure against
  const avg = recent.length ? mean(recent) : null;
  const base = missed ? avg : lastActual;
  const cap = Math.max(PROG.floor, Math.round(base * PROG.factor));
  return planKm > cap ? { cap, basis: missed ? "avg3" : "last", lastActual, avg: avg == null ? null : Math.round(avg * 10) / 10 } : null;
}

/* scaleWeek({ days, longDay, b2bDay, qDay, fixed, cap }) → { days, km, reached }
   days: planned km Mon–Sun; fixed: day indexes that must not change (events). Works in half kilometres and lands on
   whole kilometres where the floors allow it. */
export function scaleWeek({ days, longDay = null, b2bDay = null, qDay = null, fixed = [], cap }) {
  const u = days.map((v) => Math.round((+v || 0) * 2)); // half-km units
  const total = () => u.reduce((a, b) => a + b, 0);
  const target = Math.round(cap * 2);
  const locked = new Set([...(fixed || []), ...(qDay != null ? [qDay] : [])]);
  const isLong = (i) => i === longDay && !locked.has(i) && u[i] > 0;
  const isB2b = (i) => i === b2bDay && i !== longDay && !locked.has(i) && u[i] > 0;
  const plan = [...u];
  const keep70 = (i) => Math.ceil(plan[i] * PROG.longKeep);
  const dayMin = (i) => Math.min(plan[i], PROG.dayMin * 2);
  // take `need` half-km from the given days in proportion to their room above their floor
  const take = (idx, floorOf) => {
    let need = total() - target; if (need <= 0) return;
    const room = idx.map((i) => Math.max(0, u[i] - floorOf(i))); const all = room.reduce((a, b) => a + b, 0);
    if (!all) return;
    const cut = Math.min(need, all); let done = 0;
    idx.forEach((i, k) => { const c = Math.min(room[k], Math.floor((cut * room[k]) / all)); u[i] -= c; done += c; });
    for (let pass = 0; pass < 4 && done < cut; pass++) for (const i of idx) { if (done >= cut) break; if (u[i] > floorOf(i)) { u[i] -= 1; done += 1; } } // rounding rest
  };
  const idxAll = [0, 1, 2, 3, 4, 5, 6];
  const big = idxAll.filter((i) => isLong(i) || isB2b(i));
  const easy = idxAll.filter((i) => u[i] > 0 && !locked.has(i) && !isLong(i) && !isB2b(i));
  take(big, keep70);
  take(easy, dayMin);
  take(idxAll.filter(isB2b), dayMin);
  // Whole kilometres where it costs nothing: pair up the half-km days, never under a floor and never off the total.
  const floorOf = (i) => (isLong(i) ? keep70(i) : dayMin(i));
  const halves = idxAll.filter((i) => u[i] % 2 === 1 && !locked.has(i) && plan[i] % 2 === 0);
  for (let k = 0; k + 1 < halves.length; k += 2) { const [a, b] = [halves[k], halves[k + 1]]; const up = plan[a] - u[a] >= plan[b] - u[b] ? a : b, down = up === a ? b : a; if (u[down] - 1 >= floorOf(down) && u[up] + 1 <= plan[up]) { u[up] += 1; u[down] -= 1; } }
  const out = u.map((v) => v / 2);
  const km = out.reduce((a, b) => a + b, 0);
  return { days: out, km, reached: km <= cap + 1e-9 };
}
