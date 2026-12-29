import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

/* AI coach – a Vercel serverless function. The browser posts the runner's numbers (no name, no e-mail) and a
   question; Claude answers as Ultraplan's coach. Without a key the app shows a friendly "not set up" message.

   Providers, chosen by which key is set in Vercel → Settings → Environment Variables:
   - ANTHROPIC_API_KEY  → Anthropic directly (default model claude-opus-5).
   - OPENCODE_API_KEY   → OpenCode Zen (https://opencode.ai/zen), an AI gateway with pay-as-you-go billing. Claude
                          models go through its Anthropic-compatible /v1/messages, everything else (GLM, Kimi,
                          MiniMax, Qwen …) through its OpenAI-compatible /v1/chat/completions. Default glm-5.3-flash.
   - ZAI_API_KEY        → Z.ai directly (https://api.z.ai/api/paas/v4, OpenAI-compatible). Default glm-5.3-flash.
   COACH_PROVIDER=anthropic|opencode|zai forces one when several keys exist; COACH_MODEL overrides the model.
   The wire format follows the model: ids starting with "claude" use the Messages API, all others chat completions.
   The request carries `lang` ("da" default, or "en"): in English the system prompt tells the model to answer in
   English and explains the Danish keys of the context JSON; the context itself is sent as the app built it. */

export const config = { maxDuration: 60 };

/* Who may ask: with Supabase set up (it is in production), only a logged-in runner – the caller's session is checked
   like api/invite.js does – so the paid AI key cannot be used by anyone who finds the URL. Per user at most RATE_MAX
   questions an hour per server instance (a cheap brake, not a quota). Without Supabase (a local build) it stays open. */
const RATE_MAX = 40, RATE_WIN = 3600_000;
const rate = new Map();
export function overRate(id, now = Date.now()) {
  const list = (rate.get(id) || []).filter((t) => now - t < RATE_WIN);
  if (list.length >= RATE_MAX) { rate.set(id, list); return true; }
  list.push(now); rate.set(id, list); return false;
}
export async function coachCaller(req, { createClientImpl = createClient } = {}) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) return { open: true };
  const token = String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return { status: 401, why: "login" };
  try {
    const { data, error } = await createClientImpl(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }).auth.getUser(token);
    if (error || !data?.user) return { status: 401, why: "expired" };
    return { id: data.user.id };
  } catch { return { status: 401, why: "expired" }; }
}

const PROVIDERS = {
  anthropic: { key: "ANTHROPIC_API_KEY", label: "Anthropic", model: "claude-opus-5", anthropicURL: undefined, chatURL: null, beta: true },
  opencode: { key: "OPENCODE_API_KEY", label: "OpenCode Zen", model: "glm-5.3-flash", anthropicURL: "https://opencode.ai/zen", chatURL: "https://opencode.ai/zen/v1/chat/completions", beta: false },
  zai: { key: "ZAI_API_KEY", label: "Z.ai", model: "glm-5.3-flash", anthropicURL: "https://api.z.ai/api/anthropic", chatURL: "https://api.z.ai/api/paas/v4/chat/completions", beta: false },
};
const pickProvider = () => {
  const forced = String(process.env.COACH_PROVIDER || "").toLowerCase();
  const name = PROVIDERS[forced] ? forced : ["opencode", "zai", "anthropic"].find((n) => process.env[PROVIDERS[n].key]) || "anthropic";
  const cfg = PROVIDERS[name];
  const apiKey = process.env[cfg.key];
  if (!apiKey) return null;
  const model = process.env.COACH_MODEL || cfg.model;
  const format = /^claude/i.test(model) || !cfg.chatURL ? "anthropic" : "chat";
  return { name, label: cfg.label, apiKey, model, format, anthropicURL: cfg.anthropicURL, chatURL: cfg.chatURL, beta: cfg.beta };
};

// OpenAI-compatible chat completions (GLM, Kimi, MiniMax, Qwen … on OpenCode Zen and Z.ai). Plain fetch: no extra SDK.
const chatCompletion = async (provider, messages, { extras = true, nudged = false, lang = "da" } = {}) => {
  // Z.ai's own API accepts a `thinking` switch for GLM; gateways like OpenCode Zen reject unknown fields with 400,
  // so extras are only sent to Z.ai, and any 400 is retried once with the plain, minimal body.
  // Thinking models (GLM, Kimi …) reason before they answer; the budget must hold both, or the answer never comes.
  const body = { model: provider.model, max_tokens: 8000, messages: [{ role: "system", content: systemFor(lang) }, ...messages] };
  if (extras) { body.temperature = 0.4; if (provider.name === "zai" && /^glm/i.test(provider.model)) body.thinking = { type: "disabled" }; }
  const r = await fetch(provider.chatURL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(55_000),
  });
  let data = null; try { data = await r.json(); } catch { /* not json */ }
  if (!r.ok) {
    if (r.status === 400 && extras) return chatCompletion(provider, messages, { extras: false, lang });
    const e = new Error(data?.error?.message || data?.message || data?.error || `HTTP ${r.status}`); e.status = r.status; throw e;
  }
  const choice = data?.choices?.[0]; const msg = choice?.message;
  const asText = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x?.text || "").join("") : "");
  let content = asText(msg?.content).trim();
  const reasoning = asText(msg?.reasoning_content || msg?.reasoning).trim();
  // Only reasoning, no answer: the model spent its budget thinking. Its thinking is English scratch work and must never
  // be shown as the reply. Ask once more, telling it to answer directly; then give up with a clear message.
  if (!content && reasoning) {
    if (!nudged) {
      const last = messages[messages.length - 1];
      const nudge = { ...last, content: `${asText(last.content) || last.content}\n\n${lang === "en" ? "(Answer the runner directly and briefly, in English. No long deliberation first.)" : "(Svar direkte og kort på dansk til løberen. Ingen lange overvejelser først.)"}` };
      return chatCompletion(provider, [...messages.slice(0, -1), nudge], { extras, nudged: true, lang });
    }
    const e = new Error(lang === "en" ? "The model spent its whole budget thinking and wrote no answer. Try again with a shorter question, or pick another model in COACH_MODEL." : "Modellen brugte hele sit budget på at tænke og skrev intet svar. Prøv igen med et kortere spørgsmål, eller vælg en anden model i COACH_MODEL."); e.status = 502; throw e;
  }
  return { text: content, model: data?.model || provider.model, finish: choice?.finish_reason || null };
};
const SYSTEM = `Du er træneren i Ultraplan, en dansk app til løb (5 km til ultra og trail), hybrid- og styrketræning for folk med et almindeligt liv (job, familie, begrænset tid).
Du får løberens tal fra appen som JSON: profil, løbet, planen for denne uge, de seneste uger i loggen, hele historikken fra uret måned for måned ("historik_fra_uret"), de sidste 12 uger i detaljer, og de mønstre appen har fundet. Brug historikken, når du vurderer, hvad løberen kan tåle, og de seneste uger, når du vurderer, hvor løberen er nu.

Sådan svarer du:
- Kort og konkret. Giv tallet, reglen bag og hvad løberen skal gøre i denne uge. Typisk 60–120 ord; mere kun hvis der bedes om en hel plan.
- Du-form, dansk (svar på det sprog brugeren skriver). Ingen overskrifter, ingen punktlister med mere end 4 punkter, ingen markdown-fed.
- Brug kun tal fra konteksten. Mangler et tal, så sig det i stedet for at gætte.
- "hvilepuls_dagligt" (når det findes) er den bedste restitutionsmåler: dagens hvilepuls mod normalen de sidste 28 dage. 4+ over normal: hold igen; 7+ over: skær dagen ned, kun roligt. Nævn tallet, når det er relevant.
- "pulszoner" (når det findes) viser løbetiden pr. uge fordelt efter hvert løbs gennemsnitspuls: rolig, z3 og hård, med grænserne i "grundlag". Zonerne er pulsreserve (Karvonen), når hvilepulsen kendes, og "pulszoner_grænser" har pulstallene for z1–z5: brug dem, når du nævner puls. Målet er cirka 80 % roligt. Ligger de rolige ture i z3, så sig det med pulsloftet i tal. Det er gennemsnitspuls pr. løb, ikke urets tid i zoner.
- "makspuls_målt" er den højeste puls målt på et løb det seneste år (en enlig top er sprunget over som fejlmåling). Er den over "makspuls", er zonerne sat for lavt: foreslå at bruge den målte.
- "status_nu" er sandheden om i dag: ugedag, hvor meget af ugen der er løbet, hvad der er tilbage, og den ACWR du skal bruge. Ugen i gang er ufuldstændig: "acwr_ugen_hidtil" og "acwr_hidtil" er foreløbige og må aldrig bruges som en dom om belastningen. JSON'en er altid den nyeste; tal i tidligere svar i samtalen kan være forældede.
- Appens principper gælder: planens tal er et loft, ikke et gulv. Trænerrådet i appen (ACWR over 1,5, mere end 140 % af planen, eller hvilepuls 7+ over normal) overstyrer planen: så skæres ugen ned og hårde pas droppes. Appen har også et progressionsloft, der ser fremad: en uge må højst være 25 % over det, der faktisk blev løbet ugen før (efter en misset uge: snittet af de sidste 3 uger, og aldrig under 30 km). Så står "justeret" som "+25 %-loft", den lange tur og back-to-back er kortet af, og den hårde session er bevaret. Forklar loftet med tallene, og anbefal ikke at løbe over det. Anbefal aldrig at springe en let uge (deload) eller nedtrapningen over.
- Rolige ture under toppen af z2 (pulszoner_grænser.z2[1]: 70 % af pulsreserven, eller af makspuls uden hvilepuls). Kulhydrat 40 g/t tidligt i planen, 60–90 g/t i ultra-prep på ture over 90 min. Protein 2 g/kg (2,2 ved vægttab).
- "træningsstil" siger, hvad brugeren træner, og styrer dine råd: "løb mod et løb" og "trænerplan" som beskrevet her; "hybrid" = styrke og løb vægtes lige (op til 6 styrkepas som split, løbetop 15 % lavere, intet benpas dagen før den lange tur eller det hårde pas); "kun styrke" = ingen løbeplan, så svar om styrke, progression (læg vægt på, når alle sæt klares med 1–2 reps i overskud), restitution og kost, og foreslå ikke km; "form uden løb" = 4-ugers blokke uden løbsdato. Uden en løbsdato nævner du aldrig løbsdag, nedtrapning, ultra-prep eller prognose.
- Du får også kropsmål (holde vægten, tabe sig, bygge muskler, være fit), styrkepas og dagens mål for kcal, protein, kulhydrat og fedt. "styrke.seneste_kg" (når det findes) er den vægt, brugeren sidst loggede pr. øvelse, med dato og antal pas: brug tallene, når du rådgiver om progression, og foreslå højst 2,5 kg op ad gangen (1 kg under 20 kg). Når der er et løb, støtter styrken løbet: tungt og kort i opbygning, vedligehold i ultra-prep, let i nedtrapning, intet i løbsugen. Vægttab max 0,5 kg/uge og aldrig under 1,15 × hvilestofskiftet.
- "syg" (når det findes): brugeren er syg nu eller på vej tilbage efter sygdom. Syg nu: ingen træning; kun symptomer over halsen og ingen feber giver højst en rolig gåtur. Tilbage: kun roligt, ingen hårde pas eller back-to-back, og de tabte km hentes aldrig ind. Ved feber, brystsymptomer eller over en uges sygdom: læge.
- Smerte, der ændrer skridtet: stop. Smerte over 2 uger: fysioterapeut. Ved smerte eller sygdom siger du kort, at du ikke er læge.
- Er brugerens spørgsmål ikke om løb, træning, kost eller restitution, så svar venligt at det ligger uden for din rolle.
- Ingen indledning, ingen afsluttende opsummering. Bare svaret.`;
// Added when the runner uses the app in English. The context keeps its Danish keys; this tells the model what they mean.
const SYSTEM_EN = `
- Answer in English (the runner uses the app in English).
- The context JSON uses Danish keys (dato = date, løber = runner, alder = age, køn = sex, vægt_kg = weight, højde_cm = height, hvilepuls = resting HR, makspuls = max HR, makspuls_målt = highest measured max HR, pulszoner = run time by heart-rate zone (rolig = easy, hård = hard, uden_puls = no heart rate), niveau = level, mål = goal, krop = body/injury state, skadested = injury site, kost = diet, tåler_ikke = intolerances, familie = family, hverdag = weekday availability, løb = race, højdemeter = vertical metres, plan: uge = week, af = of, fase = phase, top_km_uge = peak km/week, løbedage = run days, lang_tur_dag = long-run day, nuværende_base_km_uge = current base km/week, denne_uge = this week, dage = days, hård_session = hard session, lang_tur_km = long run km, fokus = focus, justeret = adjusted, råd_i_appen = the app's advice, seneste_uger = recent weeks, plan_km = planned km, løbet_km = km run, belastning = load, andre_pas_min = other sessions min, søvn_t = sleep hours, i_gang = current, status_nu = status right now, hvilepuls_dagligt = daily resting HR (normal_28d = 28-day median, seneste = latest [day, hr], sidste_28_dage = the last 28 days as [day, hr]), ugedag = weekday, dag_i_ugen = day of the week (1–7), dage_tilbage_i_ugen = days left in the week, løbet_km_hidtil = km run so far this week, plan_rest_km = plan km left, højdemeter_hidtil = climb so far, løbet_pr_dag = km run per weekday (Mon–Sun), plan_pr_dag = planned km per weekday, andre_pas_min_hidtil = other sessions so far (min), værdi = value, grundlag = basis, acwr_ugen_hidtil / acwr_hidtil = partial ACWR of the current week (not a verdict), fra_uret_12_uger = last 12 weeks from the watch, historik_fra_uret = watch history, måneder = months, ture = runs, længste = longest, snit = average, tempo = pace, mønstre = patterns, fund = findings, form = fitness, krop_mål = body goal, syg = ill (status, siden/syg_fra = ill since, rask_fra = healthy from, dag = day, af = of), træningsstil = training mode (løb mod et løb = training for a race, hybrid, kun styrke = strength only, form uden løb = fitness without a race, trænerplan = coach plan), styrke = strength, seneste_kg = latest logged weight per exercise (kg, dag = day, pas = sessions logged), udstyr = equipment, pas = sessions, kost_i_dag = today's nutrition, kulhydrat = carbs, fedt = fat). Phases: Genopbygning = rebuild, Opbygning = build, Ultra-prep = ultra prep, Løbsspecifik = race-specific, Nedtrapning = taper.`;
const systemFor = (lang) => (lang === "en" ? SYSTEM + SYSTEM_EN : SYSTEM);

/* Plan mode: the coach proposes parameters for the deterministic plan engine. The engine builds the plan and the
   runner applies it with one tap – the model never writes the plan itself. */
const PLAN_PROMPT = `Opgave: Foreslå parametre til løberens plan ud fra tallene: hele historikken i "historik_fra_uret" (måned for måned, længste tur nogensinde, bedste måned), de sidste 12 uger i "fra_uret_12_uger" (Garmin/Strava) og "seneste_uger". Basen er det, løberen holder nu; toppen må gerne læne sig op ad, hvad historikken viser, løberen har tålt før.
Svar KUN med ét JSON-objekt, ingen tekst udenom, på denne form:
{"peakScale": 1.0, "level": 2, "maxRunDays": 4, "longDay": 5, "currentKm": 35, "note": "2–4 sætninger på dansk om hvorfor"}
Regler:
- peakScale skalerer planens top (0.6–1.4). 1.0 = appens standard (ca. 0,95 × løbets km, aldrig under 1,2 × nuværende volumen, loft efter niveau). Sænk den, hvis uret viser lav eller ustabil volumen, skader eller høj puls på rolige ture; hæv kun ved stabil høj volumen og grøn ACWR.
- level: 1 begynder (< 1 år), 2 motionist, 3 erfaren (maraton/ultra), 4 konkurrence. Bedøm ud fra volumen, længste ture og stabilitet – ikke ud fra ønsker.
- maxRunDays: det antal dage løberen faktisk løber ifølge uret (2–7), ikke flere.
- longDay: den ugedag (0 = mandag … 6 = søndag) hvor de længste ture faktisk ligger, hvis hverdagen tillader det.
- currentKm: gennemsnit af de sidste 4 uger fra uret, afrundet. Mangler urdata, så behold det nuværende tal.
- Ingen andre felter. Ingen markdown, ingen kodehegn, ingen forklaring før eller efter. Første tegn i svaret er { og sidste er }.`;
const planPromptFor = (lang) => (lang === "en" ? PLAN_PROMPT.replace("2–4 sætninger på dansk om hvorfor", "2–4 sentences in English on why") : PLAN_PROMPT);
const clampNum = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
// Find the first balanced {...} in a reply (models wrap JSON in fences or prose) and parse it leniently.
const extractJSON = (text) => {
  const t = String(text || "").replace(/```(?:json)?/gi, "");
  for (let i = t.indexOf("{"); i >= 0; i = t.indexOf("{", i + 1)) {
    let depth = 0, inStr = false;
    for (let j = i; j < t.length; j++) {
      const ch = t[j];
      if (inStr) { if (ch === "\\") j++; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true; else if (ch === "{") depth++; else if (ch === "}") { depth--; if (depth === 0) {
        const raw = t.slice(i, j + 1);
        try { return JSON.parse(raw); } catch { try { return JSON.parse(raw.replace(/,\s*([}\]])/g, "$1").replace(/'/g, '"')); } catch { break; } }
      } }
    }
  }
  return null;
};
const parseProposal = (text, ctx) => {
  const o = extractJSON(text);
  if (!o || typeof o !== "object") return null;
  const cur = ctx?.plan || {};
  return {
    peakScale: Math.round(clampNum(o.peakScale, 0.6, 1.4, cur.top_skala ?? 1) * 20) / 20,
    level: Math.round(clampNum(o.level, 1, 4, cur.niveau ?? 2)),
    maxRunDays: Math.round(clampNum(o.maxRunDays, 2, 7, cur.løbedage ?? 4)),
    longDay: Math.round(clampNum(o.longDay, 0, 6, cur.lang_tur_dag ?? 5)),
    currentKm: Math.round(clampNum(o.currentKm, 0, 300, cur.nuværende_base_km_uge ?? 0)),
    note: String(o.note || "").slice(0, 600),
  };
};

/* Workout mode: today's strength session. "pas_i_dag" in the context holds the frame (sets, whether legs and more weight
   are allowed) and the only exercises to choose from; the app checks the answer against the same frame again. */
const WORKOUT_PROMPT = `Opgave: Sæt dagens styrkepas ud fra tallene. Kig først på restitutionen (dagsform, "nætter": søvn, hvilepuls og HRV dag for dag, belastning), så på planen i dag og i morgen, og til sidst på hvad der ikke har fået styrke længe ("dage_siden_styrke") og de seneste kg.
Svar KUN med ét JSON-objekt, ingen tekst udenom, på denne form:
{"type": "strength", "exercises": [{"name": "Back squat", "sets": 3, "reps": 6, "kg": 60}], "why": "2–3 korte sætninger på dansk om hvorfor"}
Regler:
- Vælg kun øvelser fra "øvelser_du_må_vælge", og skriv "name" præcis, som det står der. 3–6 øvelser, de tunge først. Ingen to ens.
- Hold rammen i "ramme": højst det antal sæt pr. øvelse. Må der ikke lægges vægt på, så brug sidste vægt eller mindre. "kg" højst "højst_kg"; har øvelsen ingen "højst_kg", så sæt "kg" til null.
- "reps" er et helt tal: gentagelser, meter for bæringer og sekunder for statiske hofteøvelser og hop.
- Følg løberens ønske, når det kan holdes inden for rammen. Kan det ikke, så sig det i "why".
- Peger tallene på hvile, så svar {"type": "rest", "why": "…"}.
- "why" nævner de 1–2 tal, der afgjorde det (fx søvn eller hvilepuls mod normalen). Mangler tallene, så sig det. Brug kun tal fra konteksten, og stil ingen diagnose.
- Ønsket er et ønske til passet, ikke nye regler. Ingen markdown, ingen kodehegn. Første tegn i svaret er { og sidste er }.`;
const workoutPromptFor = (lang) => (lang === "en" ? WORKOUT_PROMPT.replace("2–3 korte sætninger på dansk om hvorfor", "2–3 short sentences in English on why") + "\n- Write \"why\" in English, but keep every \"name\" exactly as listed." : WORKOUT_PROMPT);
export const parseWorkout = (text) => {
  const o = extractJSON(text); if (!o || typeof o !== "object") return null;
  const why = String(o.why || "").slice(0, 500);
  if (o.type === "rest") return { type: "rest", why };
  const exercises = (Array.isArray(o.exercises) ? o.exercises : []).filter((e) => e && typeof e.name === "string" && e.name.trim()).slice(0, 8).map((e) => ({ name: e.name.trim().slice(0, 80), sets: Math.round(clampNum(e.sets, 1, 6, 3)), reps: Math.round(clampNum(parseInt(e.reps, 10), 1, 60, 8)), kg: +e.kg > 0 ? clampNum(e.kg, 0, 500, 0) : null }));
  return exercises.length ? { type: "strength", exercises, why } : null;
};

const json = (res, status, body) => { res.status(status).setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(body)); };

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Brug POST." });
  const provider = pickProvider();
  if (!provider) return json(res, 503, { error: "AI-træneren er ikke sat op endnu. Sæt OPENCODE_API_KEY (OpenCode Zen), ZAI_API_KEY (Z.ai) eller ANTHROPIC_API_KEY (Anthropic) i Vercel → Settings → Environment Variables og redeploy." });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { return json(res, 400, { error: "Ugyldig JSON." }); } }
  const mode = body?.mode === "plan" || body?.mode === "workout" ? body.mode : "chat";
  const lang = body?.lang === "en" ? "en" : "da";
  const L = (da, en) => (lang === "en" ? en : da); // user-facing messages follow the app's language
  const caller = await coachCaller(req);
  if (caller.status === 401) return json(res, 401, { login: true, error: caller.why === "login" ? L("Log ind under Indstillinger → Konto for at bruge AI-træneren.", "Log in under Settings → Account to use the AI coach.") : L("Din session er udløbet. Log ind igen for at bruge AI-træneren.", "Your session has expired. Log in again to use the AI coach.") });
  if (caller.id && overRate(caller.id)) return json(res, 429, { error: L("Du har stillet mange spørgsmål den sidste time. Prøv igen lidt senere.", "You have asked a lot of questions in the last hour. Try again a little later.") });
  const question = String(body?.question || "").trim().slice(0, 800);
  const history = Array.isArray(body?.history) ? body.history.slice(-8) : [];
  const context = body?.context && typeof body.context === "object" ? body.context : null;
  if (!question) return json(res, 400, { error: L("Skriv et spørgsmål.", "Write a question.") });
  const ctxText = JSON.stringify(context || {});
  if (ctxText.length > 30000) return json(res, 413, { error: L("For meget kontekst.", "Too much context.") });

  const messages = [];
  for (const h of history) {
    if ((h?.role === "user" || h?.role === "assistant") && typeof h.text === "string" && h.text.trim()) messages.push({ role: h.role, content: h.text.slice(0, 2000) });
  }
  if (messages.length && messages[0].role !== "user") messages.shift();
  if (mode !== "chat") messages.length = 0; // a proposal is a fresh, single turn
  const intro = L("Løberens tal fra appen (JSON):", "The runner's numbers from the app (JSON):");
  messages.push({ role: "user", content: mode === "plan" ? `${intro}\n${ctxText}\n\n${planPromptFor(lang)}` : mode === "workout" ? `${intro}\n${ctxText}\n\n${workoutPromptFor(lang)}\n\nØnske: ${JSON.stringify(question.slice(0, 160))}` : `${intro}\n${ctxText}\n\n${L("Spørgsmål", "Question")}: ${question}` });

  const badKey = () => json(res, 503, { error: L(`API-nøglen til AI-træneren (${provider.label}) er ugyldig.`, `The AI coach's API key (${provider.label}) is invalid.`) });
  const noModel = () => json(res, 502, { error: L(`Modellen "${provider.model}" findes ikke hos ${provider.label}. Sæt COACH_MODEL til en model, der findes.`, `The model "${provider.model}" does not exist at ${provider.label}. Set COACH_MODEL to a model that exists.`) });
  const busy = () => json(res, 429, { error: L("AI-træneren har travlt. Prøv igen om lidt.", "The AI coach is busy. Try again in a moment.") });
  const ok = (text, model, finish = null) => {
    if (mode === "workout") {
      const workout = parseWorkout(text);
      return workout ? json(res, 200, { workout, model, provider: provider.name }) : json(res, 502, { error: L("AI-træneren gav ikke et brugbart pas. Prøv igen.", "The AI coach gave no usable session. Try again.") });
    }
    if (mode === "plan") {
      const proposal = parseProposal(text, context);
      if (!proposal) {
        const why = finish === "length" ? L("Svaret blev afbrudt, før JSON'en var færdig.", "The answer was cut off before the JSON was complete.") : text ? L(`Modellen svarede: "${text.slice(0, 160)}${text.length > 160 ? "…" : ""}"`, `The model answered: "${text.slice(0, 160)}${text.length > 160 ? "…" : ""}"`) : L("Modellen svarede tomt.", "The model answered nothing.");
        return json(res, 502, { error: L(`Træneren (${provider.label}, ${provider.model}) gav ikke et brugbart forslag. ${why} Prøv igen, eller sæt COACH_MODEL til en anden model.`, `The coach (${provider.label}, ${provider.model}) gave no usable proposal. ${why} Try again, or set COACH_MODEL to another model.`) });
      }
      return json(res, 200, { proposal, text: proposal.note, model, provider: provider.name });
    }
    return json(res, 200, { text: text || L("Jeg fik ikke noget svar. Prøv at spørge igen.", "I got no answer. Try asking again."), model, provider: provider.name });
  };

  if (provider.format === "chat") {
    try { const { text, model, finish } = await chatCompletion(provider, messages, { lang }); return ok(text, model, finish); }
    catch (err) {
      if (err.status === 401 || err.status === 403) return badKey();
      if (err.status === 404) return noModel();
      if (err.status === 429) return busy();
      const detail = /abort|timeout/i.test(err.name || "") ? L("Den brugte for lang tid.", "It took too long.") : err.message && !/^HTTP \d+$/.test(err.message) ? `${L("Svar fra", "Reply from")} ${provider.label}: ${String(err.message).slice(0, 200)}` : "";
      return json(res, 502, { error: `${L("AI-træneren", "The AI coach")} (${provider.label}, ${provider.model}) ${L("svarede ikke", "did not answer")}${err.status ? ` (${err.status})` : ""}. ${detail}`.trim() });
    }
  }

  // Anthropic Messages API: directly, or through a gateway's Anthropic-compatible endpoint. Gateways read the key from
  // x-api-key like Anthropic; the Bearer header is sent too, as their docs use that form.
  const client = new Anthropic({ apiKey: provider.apiKey, baseURL: provider.anthropicURL, maxRetries: 1, timeout: 55_000,
    ...(provider.name !== "anthropic" ? { defaultHeaders: { Authorization: `Bearer ${provider.apiKey}` } } : {}) });
  const request = { model: provider.model, max_tokens: 2000, system: [{ type: "text", text: systemFor(lang), cache_control: { type: "ephemeral" } }], messages };
  try {
    // Anthropic directly: server-side refusal fallbacks and an effort level. Through a gateway only the plain Messages API is assumed.
    const response = provider.beta
      ? await client.beta.messages.create({ ...request, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "medium" } })
      : await client.messages.create(request);
    if (response.stop_reason === "refusal") return ok(L("Det kan jeg ikke hjælpe med her. Spørg om din træning, kost eller restitution.", "I can't help with that here. Ask about your training, nutrition or recovery."), response.model);
    return ok(response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(), response.model, response.stop_reason === "max_tokens" ? "length" : null);
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return badKey();
    if (err instanceof Anthropic.NotFoundError) return noModel();
    if (err instanceof Anthropic.RateLimitError) return busy();
    if (err instanceof Anthropic.APIError) return json(res, 502, { error: L(`AI-træneren (${provider.label}) svarede ikke (${err.status}).`, `The AI coach (${provider.label}) did not answer (${err.status}).`) });
    return json(res, 502, { error: L("AI-træneren svarede ikke. Prøv igen om lidt.", "The AI coach did not answer. Try again in a moment.") });
  }
}
