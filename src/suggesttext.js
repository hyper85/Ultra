import { t, tn, locale } from "./i18n.js";
import { FOCUS } from "./suggest.js";

/* The words for frame()'s answer (suggest.js): a headline for the day and one sentence per reason. */
export const focusName = (k) => t(FOCUS.find(([x]) => x === k)?.[1] || "Styrke");
const HEAD = { normal: "Klar til at løfte", hold: "Hold lidt igen", light: "Let i dag", rest: "Hvil i dag" };
export const headOf = (f) => t(HEAD[f.level]);

// One sentence per reason from frame().
export function whyText(w) {
  if (w.k === "sick") return t("Du er syg. Ingen styrke, før du er rask igen.");
  if (w.k === "event") return t("Du har løb i dag. Styrken venter.");
  if (w.k === "raceweek") return t("Løbsuge: ingen styrke. Gem kræfterne til løbet.");
  if (w.k === "load") return t("Belastningen er høj (ACWR {n}): et sæt mindre, og ingen ekstra vægt.", { n: (Math.round(w.acwr * 100) / 100).toLocaleString(locale()) });
  if (w.k === "return") return t("Du er på vej tilbage efter sygdom, så det bliver let.");
  if (w.k === "form-good") return t("Kroppen er klar: dagsform {n}.", { n: w.score });
  if (w.k === "form-ok") return t("Dagsform {n}: et sæt mindre, og ingen ekstra vægt.", { n: w.score });
  if (w.k === "form-low") return t("Dagsform {n}: kun let core, eller hvil helt.", { n: w.score });
  if (w.k === "form-rest") return t("Dagsform {n}: kroppen beder om hvile. Sov, spis og gå en tur.", { n: w.score });
  if (w.k === "noform") return t("Ingen hvilepuls fra uret endnu, så forslaget bygger på din træning.");
  if (w.k === "legs") {
    if (w.when === "sore") return t("Benene fik styrke for nylig, så de hviler.");
    if (w.when === "near") return tn(w.n, "Benene spares: løb i morgen.", "Benene spares: løb om {n} dage.");
    const what = w.what === "event" ? t("løb") : w.what === "long" ? t("lang tur") : t("hårdt pas");
    return w.when === "tomorrow" ? t("Benene spares: {what} i morgen.", { what }) : w.when === "today" ? t("Benene spares: {what} i dag.", { what }) : t("Benene spares: {what} i går.", { what });
  }
  if (w.k === "due") return w.n == null ? t("{group}: ingen styrke registreret i 4 uger.", { group: focusName(w.g) }) : tn(w.n, "{group} fik sidst styrke for 1 dag siden.", "{group} fik sidst styrke for {n} dage siden.", { group: focusName(w.g) });
  if (w.k === "extra") return tn(w.n, "Ugens styrkepas fra planen er klaret. Det her er ekstra.", "Ugens {n} styrkepas fra planen er klaret. Det her er ekstra.");
  return "";
}
