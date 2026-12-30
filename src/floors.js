/* Floors climbed on a stair stepper. Strava has no field for them, so the runner types them on the stored session
   (`floors` on the activity). A floor is 3 m, the height a Garmin watch counts with. They stand on their own: they never add to
   run km, km-effort or the plan (the session's load is still minutes × RPE). */
export const FLOOR_M = 3;
export const MAX_FLOORS = 3000;
export const cleanFloors = (v) => { const n = Math.round(+String(v ?? "").replace(",", ".")); return n > 0 && n <= MAX_FLOORS ? n : 0; };
export const isStairs = (a) => !!a && (a.sport === "stairs" || (!a.sport && /stair|stepper|floor ?climb|trappe(?!løb)/i.test(a.type || "")));
export const climbOf = (floors) => Math.round(cleanFloors(floors) * FLOOR_M);
// Set or clear the floors on a stored session.
export const withFloors = (a, v) => { const { floors: _f, ...rest } = a; const n = cleanFloors(v); return n ? { ...rest, floors: n } : rest; };
/* floorsSince(acts, day) → { floors, climb, n } from that day on: all sessions with floors. */
export const floorsSince = (acts, day = "") => { const l = Object.values(acts || {}).filter((a) => a && cleanFloors(a.floors) && a.day >= day); const floors = l.reduce((s, a) => s + a.floors, 0); return { floors, climb: climbOf(1) * floors, n: l.length }; };
