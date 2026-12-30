/* The sports the free training log knows. One row per sport: k (stored on the activity as `sport`), n (Danish name,
   shown through t()), type (the activity type stored, so load, dedupe and labels work like an imported session),
   s (which numbers a set has, see SCHEMAS), g (colour group on Fremgang), top (on the first grid).
   A runner can add their own sport: p.sports = [{ k: "x-…", n: "Kajakpolo", s: "rounds" }]. */
export const SPORTS = [
  { k: "run", n: "Løb", type: "Run", s: "dist", g: "run", top: 1 },
  { k: "strength", n: "Styrke", type: "Strength", s: "kg", g: "strength", top: 1 },
  { k: "boxing", n: "Boksning", type: "Boxing", s: "rounds", g: "fight", top: 1 },
  { k: "kickboxing", n: "Kickboxing", type: "Kickboxing", s: "rounds", g: "fight", top: 1 },
  { k: "mma", n: "MMA", type: "MMA", s: "rounds", g: "fight", top: 1 },
  { k: "ride", n: "Cykling", type: "Ride", s: "dist", g: "ride", top: 1 },
  { k: "swim", n: "Svømning", type: "Swim", s: "swim", g: "swim", top: 1 },
  { k: "muaythai", n: "Thaiboksning", type: "MuayThai", s: "rounds", g: "fight" },
  { k: "bjj", n: "Brasiliansk jiu-jitsu", type: "BJJ", s: "rounds", g: "fight" },
  { k: "wrestling", n: "Brydning", type: "Wrestling", s: "rounds", g: "fight" },
  { k: "judo", n: "Judo", type: "Judo", s: "rounds", g: "fight" },
  { k: "karate", n: "Karate", type: "Karate", s: "rounds", g: "fight" },
  { k: "taekwondo", n: "Taekwondo", type: "Taekwondo", s: "rounds", g: "fight" },
  { k: "crossfit", n: "Crossfit", type: "Crossfit", s: "kg", g: "strength" },
  { k: "hiit", n: "HIIT", type: "HIIT", s: "rounds", g: "strength" },
  { k: "padel", n: "Padel", type: "Padel", s: "score", g: "ball" },
  { k: "tennis", n: "Tennis", type: "Tennis", s: "score", g: "ball" },
  { k: "badminton", n: "Badminton", type: "Badminton", s: "score", g: "ball" },
  { k: "squash", n: "Squash", type: "Squash", s: "score", g: "ball" },
  { k: "football", n: "Fodbold", type: "Soccer", s: "time", g: "ball" },
  { k: "handball", n: "Håndbold", type: "Handball", s: "time", g: "ball" },
  { k: "basketball", n: "Basketball", type: "Basketball", s: "time", g: "ball" },
  { k: "volleyball", n: "Volleyball", type: "Volleyball", s: "score", g: "ball" },
  { k: "stairs", n: "Trappemaskine", type: "StairStepper", s: "time", g: "other" },
  { k: "rowing", n: "Roning", type: "Rowing", s: "swim", g: "other" },
  { k: "hike", n: "Vandring", type: "Hike", s: "dist", g: "other" },
  { k: "climb", n: "Klatring", type: "RockClimbing", s: "time", g: "other" },
  { k: "xcski", n: "Langrend", type: "NordicSki", s: "dist", g: "other" },
  { k: "ski", n: "Alpint skiløb", type: "AlpineSki", s: "time", g: "other" },
  { k: "yoga", n: "Yoga", type: "Yoga", s: "time", g: "other" },
  { k: "dance", n: "Dans", type: "Dance", s: "time", g: "other" },
];
/* The two numbers of a set. a / b: their labels; unit: the column head; one / many: "1 runde", "{n} runder"; pause: the
   rest that starts when a set is ticked (seconds, 0 = none). kg and reps, rounds in minutes with an effort, metres
   and a time, kilometres and minutes, the score of a set, or just minutes. */
export const SCHEMAS = {
  kg: { a: "Kg", b: "Reps", unit: "Sæt", one: "1 sæt", many: "{n} sæt", add: "Tilføj sæt", pause: 90, start: ["", "8"] },
  rounds: { a: "Minutter", b: "RPE", unit: "Runde", one: "1 runde", many: "{n} runder", add: "Tilføj runde", pause: 60, start: ["3", ""] },
  swim: { a: "Meter", b: "Tid", unit: "Nr.", one: "1 interval", many: "{n} intervaller", add: "Tilføj interval", pause: 20, start: ["100", ""] },
  dist: { a: "Km", b: "Minutter", unit: "Nr.", one: "1 del", many: "{n} dele", add: "Tilføj del", pause: 0, start: ["", ""] },
  score: { a: "Dig", b: "Modstander", unit: "Sæt", one: "1 sæt", many: "{n} sæt", add: "Tilføj sæt", pause: 0, start: ["", ""] },
  time: { a: "Minutter", b: "RPE", unit: "Del", one: "1 del", many: "{n} dele", add: "Tilføj del", pause: 0, start: ["", ""] },
};
export const SCHEMA_NAMES = [["kg", "Sæt med kg og reps"], ["rounds", "Runder med minutter og RPE"], ["dist", "Km og minutter"], ["swim", "Meter og tid"], ["score", "Resultat, dig mod modstander"], ["time", "Kun tid"]];
// Colour groups on Fremgang, bottom to top in the stacked bars.
export const GROUPS = [["run", "Løb"], ["strength", "Styrke"], ["fight", "Kampsport"], ["ride", "Cykling"], ["swim", "Svømning"], ["ball", "Boldspil og ketsjer"], ["other", "Andet"]];
// Names offered under "Tilføj øvelse" (Danish, shown with t()). The strength names are the plan's own (strength.js), so
// the kilos land in the same series. FIRST: what a new session of that kind starts with, so a tap on a sport is enough.
export const SUGGEST = {
  kg: ["Back squat", "Rumænsk dødløft", "Bænkpres", "Skulderpres med stang", "Roning med stang", "Pull-ups", "Bulgarian split squat", "Hip thrust med stang", "Trap bar-dødløft", "Gående udfald med håndvægte", "Lægløft på ét ben med vægt", "Farmer's carry"],
  rounds: ["Sæk", "Pads", "Sparring", "Skyggeboksning", "Teknik", "Sjippetov", "Opvarmning"],
  grapple: ["Sparring", "Teknik", "Nedtagninger", "Gulvkamp", "Opvarmning"],
  swim: ["Intervaller", "Crawl", "Brystsvømning", "Rygcrawl", "Benspark", "Opvarmning"],
  dist: ["Hele turen", "Intervaller", "Opvarmning", "Nedkøling"],
  score: ["Kamp", "Træningskamp"],
  time: ["Træning", "Kamp", "Teknik", "Opvarmning"],
};
export const FIRST = { kg: null, rounds: "Runder", swim: "Intervaller", dist: "Hele turen", score: "Kamp", time: "Træning" };
export const suggestFor = (sp) => (["mma", "bjj", "wrestling", "judo"].includes(sp.k) ? SUGGEST.grapple : SUGGEST[sp.s]) || [];
export const isCustom = (k) => typeof k === "string" && k.startsWith("x-");
export const findSport = (k, custom = []) => SPORTS.find((x) => x.k === k) || (custom || []).filter((x) => x?.k === k).map((x) => ({ ...x, type: "Sport", g: "other", custom: true }))[0] || null;
