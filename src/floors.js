/* Floors climbed on a stair stepper. Strava has no field for them, so the runner types them on the stored session
   (`floors` on the activity). A floor is 3 m, the height a Garmin watch counts with. Their metres count in the
   climbing totals like a treadmill's incline does (climbSince), but never in run km, km-effort or the plan: the load of
   the session is already its minutes × RPE, so km-effort would count it twice. */
export const FLOOR_M = 3;
export const MAX_FLOORS = 3000;
export const cleanFloors = (v) => { const n = Math.round(+String(v ?? "").replace(",", ".")); return n > 0 && n <= MAX_FLOORS ? n : 0; };
export const isStairs = (a) => !!a && (a.sport === "stairs" || (!a.sport && /stair|stepper|floor ?climb|trappe(?!løb)/i.test(a.type || "")));
export const climbOf = (floors) => Math.round(cleanFloors(floors) * FLOOR_M);
// Set or clear the floors on a stored session.
export const withFloors = (a, v) => { const { floors: _f, ...rest } = a; const n = cleanFloors(v); return n ? { ...rest, floors: n } : rest; };
/* floorsSince(acts, day) → { floors, climb, n } from that day on: all sessions with floors. */
export const floorsSince = (acts, day = "") => { const l = Object.values(acts || {}).filter((a) => a && cleanFloors(a.floors) && a.day >= day); const floors = l.reduce((s, a) => s + a.floors, 0); return { floors, climb: climbOf(1) * floors, n: l.length }; };
// Metres up on a stair session: the typed floors, else what the watch measured. 0 for any other session.
export const stairClimb = (a) => (isStairs(a) ? (cleanFloors(a.floors) ? climbOf(a.floors) : Math.round(+a.vert || 0)) : 0);
/* climbSince(acts, { from, to, counts }) → { total, stairs }: metres up from `from` to `to` (days, inclusive). `counts(a)` says which
   sessions count their own climb (the runs, and hikes when they count as km); stair sessions always count. */
export const climbSince = (acts, { from = "", to = "9999", counts = () => false } = {}) => { let run = 0, stairs = 0; for (const a of Object.values(acts || {})) { if (!a || !(a.day >= from) || a.day > to) continue; if (counts(a)) run += +a.vert || 0; else stairs += stairClimb(a); } return { total: Math.round(run + stairs), stairs }; };
