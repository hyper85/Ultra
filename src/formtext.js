import { t, locale } from "./i18n.js";
import { REST_UNDER } from "./suggest.js";

/* The words for Dagsform (readiness.js): one line per number, what took points off today, and what a low day means for
   the session on the plan. Advice only; the plan itself is never changed by it. */
const num = (n, d = 1) => n.toLocaleString(locale(), { maximumFractionDigits: d });

export function formLine(x) {
  if (x.k === "hr") return x.d > 0 ? t("Hvilepuls {hr} er {d} over din normal ({n})", { hr: x.hr, d: x.d, n: x.normal }) : t("Hvilepuls {hr} mod normal {n}", { hr: x.hr, n: x.normal });
  if (x.k === "sleep") return x.pts < 0 ? t("Søvn {h} t, under 7 t", { h: num(x.sleep) }) : t("Søvn {h} t, nok", { h: num(x.sleep) });
  if (x.k === "hrv") return t("HRV {v} mod normal {n}", { v: Math.round(x.hrv), n: x.hrvNormal });
  return x.pts < 0 ? t("Belastning sidste uge, ACWR {v}, over 1,3", { v: num(x.acwr, 2) }) : t("Belastning sidste uge, ACWR {v}, ikke for høj", { v: num(x.acwr, 2) });
}

const WHAT = { hr: "høj hvilepuls", sleep: "kort søvn", hrv: "lav HRV", load: "høj belastning" };
export function formWhy(form) {
  const cost = form.parts.filter((x) => x.pts < 0), names = cost.map((x) => t(WHAT[x.k]));
  if (!cost.length) return t("Intet trækker ned. Et pejlemærke, ikke en medicinsk måling.");
  const list = names.length > 1 ? t("{a} og {b}", { a: names.slice(0, -1).join(", "), b: names.at(-1) }) : names[0];
  // A high pulse on a day with enough sleep puzzles people: say what the watch can't tell us.
  const body = form.level !== "good" && cost.some((x) => x.k === "hr" || x.k === "hrv");
  return [t("Det trækker ned: {what}.", { what: list }), body ? t("Puls og HRV kan også reagere på sen sengetid, sen mad, alkohol, stress, for lidt væske eller sygdom på vej. Appen kan ikke se hvad.") : "", t("Et pejlemærke, ikke en medicinsk måling.")].filter(Boolean).join(" ");
}

/* day: { hard, long, run, lift } = what is still left on the plan today. null when the day needs no word. */
export function formAdvice(form, { hard, long, run, lift, hrCap } = {}) {
  if (!form || form.level !== "low" || !(run || lift)) return null;
  const n = form.score;
  if (n < REST_UNDER) return t("Dagsform {n}: hvil i dag. Planen er uændret, og du skal ikke indhente passet.", { n });
  const s = [hard ? t("Dagsform {n}: spring den hårde session over. Løb kort og roligt, puls under {hr}, eller hvil.", { n, hr: hrCap })
    : long ? t("Dagsform {n}: ikke dagen til en lang tur. Løb kort og roligt, puls under {hr}, eller hvil, og se på tallet i morgen.", { n, hr: hrCap })
    : run ? t("Dagsform {n}: hold turen kort og helt rolig, puls under {hr}, eller hvil.", { n, hr: hrCap })
    : t("Dagsform {n}: vent med den tunge styrke. Let core er fint.", { n })];
  if (run && lift) s.push(t("Vent også med styrken."));
  return s.join(" ");
}
