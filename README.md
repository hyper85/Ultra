# Ultraplan

Periodiseret ultra-træningsplan, pulszoner, kost og ACWR-belastningstjek – regner selv ud fra dine tal.
Bygget med Vite + React. PWA: kan lægges på hjemmeskærmen som app.


**Al slags træning.** Under Træning starter du et pas i 30 sportsgrene (kampsport, styrke, cykling, svømning, boldspil og
ketsjer m.m.) eller laver din egen. Et pas har øvelser og sæt: kg og reps, runder med minutter og RPE, meter og tid, km og
minutter eller et resultat. Appen husker sidste gang, tæller pausen ned, siger til ved rekord og holder passet på telefonen,
til du gemmer, også uden net. Gem et pas i Mine pas, og tag det igen med ét tryk. Fremgang viser tid pr. uge fordelt på sport,
udviklingen pr. øvelse og rekorder. I sportsgrene med runder styrer
rundetimeren passet: 10 sekunder til at gøre sig klar, klokke ved start og slut, tre slag 10 sekunder før, pause mellem
runderne og flueben ved hver runde, der er klaret. Et hårdt pas i enhver sport tæller med i belastningen, som planen tager hensyn til.

**Forslag til i dag.** Appen foreslår dagens styrkepas ud fra hvilepuls, søvn, HRV, belastning, planen og hvad der ikke har
fået styrke længe. Benene spares omkring lange ture, hårde pas og løb, og på en træt dag bliver det let core eller hvile.
Med ét tryk kan AI-træneren sætte passet i stedet, også efter et ønske, men kun inden for de samme grænser for sæt, kilo og
benpas. Passet kan køres i fuld skærm: ét sæt ad gangen, pausen tæller ned, og rekorder bliver vist. Planen ændres aldrig.

**Etager.** På et pas på trappemaskine kan du skrive, hvor mange etager du gik, også når passet er hentet fra Strava. Appen
regner det om til meter op (3 m pr. etage). De tæller med i højdemeterne på Fremgang og i ugeteksten,
ligesom løbebåndets stigning, men ikke i løbe-km, km-effort eller planen.

## Sprog

Appen findes på dansk og engelsk. Vælg under Indstillinger → Sprog, på login-siden eller øverst i spørgeskemaet. Valget gemmes på enheden; en ny installation følger telefonens sprog. Dansk er kildesproget: alle tekster i koden er danske og slås op i `src/lang/en-*.js`, når engelsk er valgt (`t()` i `src/i18n.js`). AI-træneren svarer på det valgte sprog.

## Løbsdag og kalender

Under Plan → Løbsdag regner appen pacing (splits pr. 10 km med kontrolleret start), mad og drikke undervejs (kulhydrat, væske, natrium pr. time og i alt) og en pakkeliste efter distance og årstid. Skriv din måltid, ellers bruges appens skøn ud fra dit rolige tempo. "Læg planen i din kalender" gemmer hele planen som en .ics-fil til Google/Apple/Outlook: én aftale pr. dag med løb, styrke, events og løbet. Ugen i gang kommer med, som appen viser den – også når trænerrådet har skåret den ned. Filen er et øjebliksbillede, så hent den igen, når planen ændrer sig; hver dag har et fast id, så kalenderen opdaterer dagene i stedet for at lave dubletter. Dagene er markeret "Optaget" (Outlook på telefonen viser ellers kun en tynd streg uden titel), så læg filen i en egen "Ultraplan"-kalender, hvis den ikke skal blokere arbejdskalenderen.

## Før et event, efter en sprunget dag

Tre dage før et event fra trænerplanen viser I dag et kort med ugedag, starttid, distance, mad og drikke undervejs
(g kulhydrat i timen, geler i alt, liter) og en huskeliste; dagen før: "pak tasken i aften". Springer du en planlagt
tur over, siger I dag det næste dag og beder dig lade den ligge. Lange ture får en linje med forventet tid, kulhydrat
at tage med, væske og et mål for højdemeter ud fra løbets profil. Styrkepas får RPE-knapper som løb. Under Indstillinger → Data
→ Eksportér kan loggen og alle ture hentes som CSV.

## Styrke, der skifter

Styrkepassene er bygget af bevægelsesmønstre (squat, hoftebøj, ét ben, læg, hofte, træk, ryg, core, bæring), og hver
uge vælger sin variant, så to uger aldrig er ens. På trænerplanen er passene rettet mod et bjergultra: A = ben og hofte
med step-ups, B = ryg og core (træk, rygstræk, to core-øvelser, bæring). Trænerens dage, ankelrutine og regel beholdes.

## Træningsform – løb, hybrid, styrke eller form

Spørgeskemaet starter med "Hvad vil du træne?", og du kan skifte når som helst under Indstillinger → Træningsform:

- **Løb mod et løb** – 5 km til ultra. Planen bygger op mod løbsdagen og trapper ned (3 uger før ultra, 2 før maraton,
  1 før kortere løb). Kortere løb får en langtur, der er længere end løbet, og en "Løbsspecifik" fase i stedet for ultra-prep.
- **Hybrid – løb og styrke** – styrken er et mål i sig selv: op til 6 pas om ugen som split (1 hele kroppen ·
  2 ben/overkrop · 3 ben/overkrop/hele kroppen · 4 ben/overkrop/kraft/træk · 5 ben/bryst-skuldre/træk/kraft/hele kroppen ·
  6 ben/bryst-skuldre/træk/kraft/overkrop/hele kroppen), tungere dosis (4×5–8 i opbygningen) og en løbetop 15 % lavere.
  Et benpas lægges aldrig dagen før den lange tur eller den hårde session, hvis et overkropspas kan tage dagen.
  Styrkedage får 150 kcal ekstra (ikke ved vægttab). Med en løbsdato bygger planen mod løbet, uden kører den i blokke.
- **Kun styrke** – 2–6 styrkepas om ugen og ingen løbeplan. Ugen tæller styrkepas; ture og cardio kan stadig logges.
- **Form uden løb** – løb for formens skyld i 4-ugers blokke: tre uger op, en let uge. Toppen er et holdbart skridt over
  din nuværende mængde (højst 1,5 × og +30 km), og planen kører videre uden slutdato.

Uden et løb er der ingen nedtælling, Løbsdag eller prognose. Løbedage kan sættes fra 2 til 7. Den indbyggede trænerplan
(Hammer Trail) tilbydes kun den profil, der allerede bruger den; andre kan importere deres egen træners plan under
Indstillinger → Trænerplan. Trænerplanen ignorerer træningsformen: den beholder sine dage, km og pas.

## Syg

På I dag kan du trykke "Syg? Sæt planen på pause". Så hviler planen fra i dag, og kortet siger, hvad du må: kun ondt i
halsen eller snot og ingen feber giver en rolig gåtur; feber, ømme muskler, hoste eller tryk i brystet betyder hvile.
Når du trykker "Jeg er rask igen", kommer du tilbage over lige så mange dage, som du var syg (3–14): først halv
mængde, så tre fjerdedele, ingen hårde pas, ingen back-to-back og den lange tur højst det halve. De tabte km hentes ikke
ind. Planens egne tal ændres ikke ("Vis original"), og AI-træneren får besked.

## Hurtig og offline

- Browseren henter kun de dele af Supabase, appen bruger (login og databasen): den første download er ca. 100 KB
  mindre end med den fulde klient.
- Appen åbner uden net. Service-workeren gemmer kun appens egne filer, aldrig svar fra Supabase, Strava, Garmin
  eller `/api`, og den rydder gamle versioner op. På et dårligt net bruges den gemte udgave efter 4 sekunder.
- Et kald til serveren, der aldrig svarer, stopper efter 75 sekunder med en besked i stedet for at hænge.

## Slet historik

Indstillinger → Nulstil → "Slet historik" sletter ture, ugelog og daglig hvilepuls og sætter en startdato for historikken. Ture fra
før den dag kommer ikke ind igen – hverken ved genindlæsning, Strava, Garmin eller filimport. "Tillad ældre ture igen"
fjerner grænsen. Profil, plan og indstillinger bliver stående.

En enkelt tur fra Strava, Garmin eller en fil, som du sletter med "Slet", bliver også væk: den hentes ikke igen ved næste
synk eller import, og dens km tæller ikke i ugen. Under Indstillinger → Nulstil står, hvor mange slettede ture der holdes ude,
og "Hent slettede ture igen" slår det fra. En tur, du selv har tastet, kan altid tastes igen.

## Km-effort: højdemeter tæller som km

Km-effort = km + højdemeter / 100. 100 højdemeter svarer cirka til 1 km fladt, så 6,05 km med 362 m+ er 9,67 km-effort.
Det gælder kun løb: gang og vandring beholder deres km, og en løbebåndstur uden stigning er lig sine km.

- Ugekortet, "Denne uge", "Snit sidste 4 uger" og Log viser km-effort ved siden af km, fx "49 km · 56 km-effort",
  når ugen har højdemeter. En flad uge vises som før.
- Belastningen (ACWR) og progressionsloftet regner i km-effort, så en bakket uge tæller som den belastning, den var.
- Planens km-mål er stadig almindelige km.

## Progressionsloft: højst 25 % over sidste uge

ACWR-reglen reagerer, når belastningen allerede er steget. Progressionsloftet ser fremad: ugen må højst være 25 % over
de km, du faktisk løb ugen før (kun løb, ikke gang). Er planen højere, skæres ugen ned til loftet.

- Loftet er aldrig under 30 km.
- Løb du under halvdelen af ugens plan i sidste uge (sygdom, rejse), bruges snittet af de sidste tre uger i stedet.
- Er der ikke logget løb i tre uger, er der intet loft. Løbsugen røres aldrig.
- Lette uger og nedtrapning følger samme regel: loftet sænker kun en uge, det hæver den aldrig.
- Først kortes den lange tur og back-to-back (den lange tur bliver mindst 70 % af planen), derefter de rolige dage
  (mindst 4 km pr. dag). Den hårde session står som planlagt, og ingen løbedag fjernes.
- Gælder både loftet og trænerrådet (ACWR), vinder den laveste uge.

Ugekortet viser "Justeret: +25 %-loft (sidste uge X km)" med "Vis original".

## Styrkelog, Dagsform, ugens gennemgang, rekorder og hurtig log

- **Styrkelog.** På en styrkedag har hver øvelse med vægt et kg-felt. Feltet viser, hvad du løftede sidst, foreslår næste
  trin (1 kg under 20 kg, ellers 2,5 kg), når du har løftet samme vægt to gange i træk, og markerer en ny rekord.
  Fremgang → "Styrke, kg" viser første og seneste vægt pr. øvelse. AI-træneren får de seneste vægte med.
- **Dagsform.** Et tal fra 0 til 100 på I dag, når uret leverer daglig hvilepuls: 100 minus fradrag for hvilepuls over din
  normal (7,5 pr. slag), søvn under 7 timer (10 pr. time), HRV mere end 10 % under normal og ACWR over 1,3. Tryk på kortet
  for at se hvert fradrag. Det er et pejlemærke, ikke en medicinsk måling.
- **Ugens gennemgang.** Under Træner ser AI-træneren på sidste uge: hvad gik godt, hvad skal justeres, og ét fokus for
  denne uge. Gennemgangen gemmes på enheden for den uge.
- **Rekorder.** Fremgang viser længste tur, største uge, mest stigning og hurtigste tur over 5 km. "Det kan du løbe"
  anslår 5 km, 10 km, halvmaraton og maraton med Riegels formel ud fra dine hurtigste ture det seneste år. Hver
  distance bruger den tur, der giver den bedste tid, så estimatet aldrig er langsommere end en tid, du faktisk har løbet.
- **Hurtig log.** I log-formularen kan du skrive "8 km på 48 min, hårdt" eller trykke på mikrofonen og sige det. Appen
  udfylder felterne, og du gemmer selv. Mikrofonen bruger browserens talegenkendelse; i Chrome sendes lyden til Googles
  tjeneste, så skriv i stedet, hvis du ikke vil det.

## Hvilepuls dag for dag

Garmins pulsrapport (connect.garmin.com i browseren → Puls → 4 uger → ⋮ → Eksportér) lægger hvilepulsen ind dag for dag. Årsrapporten (1 år) har ét ugesnit pr. række og lægges kun i ugeloggen, så dagsværdierne bliver stående.
Overblik viser de sidste 28 dage mod din normal (medianen) og siger, når dagens tal ligger 4 eller 7 slag over; AI-træneren
får samme serie og bruger den som restitutionsmål. Ugernes gennemsnit lander stadig i loggen. Skærmbilleder kan ikke
læses, og appen siger hvor CSV-filen hentes.

## Løbebånd og højdemeter

Logger du en tur på løbebånd, kan du skrive stigningen i %. Appen regner højdemeter (km × 10 × %), "flad indsats" (100 højdemeter ≈ 1 km) og sammenligner med løbets egen profil (m pr. km), så du kan se, om turen matcher det, du træner til. Højdemeter tæller med i ugens belastning og ACWR, og Strava-ture får deres højdemeter med automatisk. En løbebåndstur fra Strava har 0 højdemeter (uret måler ikke stigning indendørs): tryk "↗ Stigning" ved turen på dagen og skriv båndets %. Det bliver stående ved næste synk. Overblik viser højdemeter de sidste 4 uger mod det, løbet kræver.

## Trænerplanen (coach-plan.json)

Appen bruger trænerens plan (planVersion v4). En ny version importeres under Indstillinger → Trænerplan, som coach-plan.json eller som trænerens Excel-ark (kun Plan-fanen læses). En import skifter kun planens uger, dage, sessioner, fokus og events ud. Loggen, RPE, hvilepuls, søvn, vægt og data fra uret bliver stående. Tracker-fanen i Excel importeres aldrig: appen fører sin egen log.

Events i planen (fx Mammut March, BakkeTrail) erstatter planens dag, og ugen efter et event over 6 timer bliver restitution. I dag viser nedtælling til næste event. Overblik viser aerob effektivitet (tempo ved puls 130 nu mod for 4 uger siden), "Send uge til træner" kopierer ugen som tekst, og Plan → Løbsdag har en løbsplan med omgange, klokkeslæt og cutoff.

## Kør lokalt
    npm install
    npm run dev

## Deploy til Vercel (2 minutter)
1. Læg mappen i et GitHub-repo (eller kør `npx vercel` i mappen).
2. På vercel.com → Add New Project → vælg repoet. Framework: Vite. Build: `npm run build`. Output: `dist`.
3. Deploy. Du får en URL som https://ultraplan.vercel.app.

## På telefonen
- Android (Chrome): åbn URL'en → menu (⋮) → "Føj til startskærm" / "Installer app". Kører som app uden browserbjælke.
- iPhone (Safari): Del-knappen → "Føj til hjemmeskærm".
- Rigtig APK: kør `npx @capacitor/cli init` + `npx cap add android` og byg i Android Studio – eller brug pwabuilder.com, som pakker PWA'en til en APK/Play Store-pakke.

Data (profil + log) gemmes lokalt på enheden (localStorage). Ingen server, ingen konto.

## Login og sync (valgfrit)

Appen virker uden konto – alt gemmes lokalt på telefonen. Vil du kunne logge ind og få dine indstillinger,
log og importerede ture med på tværs af enheder, kobles den på et gratis Supabase-projekt:

1. Opret et projekt på https://supabase.com (Free plan rækker).
2. SQL Editor → indsæt indholdet af `supabase/schema.sql` → Run.
3. Authentication → URL Configuration: sæt *Site URL* til din Vercel-adresse (fx `https://ultra-lime-nu.vercel.app`)
   og tilføj den samme adresse under *Redirect URLs*.
4. Project Settings → API: kopier *Project URL* og *anon public*-nøglen.
5. Vercel → projektet → Settings → Environment Variables:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
6. Authentication → Email Templates: indsæt skabelonerne fra `supabase/` som body og sæt emnet:
   - *Magic link or OTP*: `email-magic-link.html`, emne `Din Ultraplan-kode: {{ .Token }}`
   - *Confirm sign up*: `email-confirm-signup.html`, emne `Velkommen til Ultraplan – din kode: {{ .Token }}`
   - *Invite user*: `email-invite.html`, emne `Du er inviteret til Ultraplan` (inviter fra Authentication → Users → Invite)
   - *Reset password*: `email-reset-password.html`, emne `Log ind i Ultraplan igen: {{ .Token }}`
   Alle skabeloner viser logoet, koden (hvor der er en) og en knap. Appen bruger ingen adgangskode, så "Reset password"
   forklarer bare, at man logger ind med en kode, og giver en ny.
7. Redeploy (Deployments → ⋯ → Redeploy). Appen viser nu en landingsside med login.

Login sker med en 6-cifret kode på mail (ingen adgangskode); linket i mailen virker også. Glemt adgangskode findes
derfor ikke: man beder bare om en ny kode.

**Inviter en ven** (Indstillinger → Konto, når du er logget ind) sender Supabase-mailen *Invite user* via `api/invite.js`.
Det kræver én hemmelig miljøvariabel i Vercel: `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API →
service_role). Nøglen må aldrig ligge i klienten; funktionen tjekker, at afsenderen er logget ind, før den
inviterer. Du kan også invitere fra Supabase → Authentication → Users → Invite user. Anon-nøglen er beregnet til at ligge i klienten;
adgangen til data styres af row level security i `schema.sql`, så hver bruger kun kan se sin egen række.

## Træner: det appen lærer om dig, og en AI-træner (valgfrit)

Hver hård session i planen har en forklaring på, hvordan den løbes (puls, fart, pauser, opvarmning), på "I dag" og under ugen på "Plan". Rolige ture viser dit eget typiske rolige tempo, når uret har leveret nok ture.

Under fanen "Træner" viser appen, hvad den har lært af din log og dine ture: om du rammer planen, hvilke
dage der bliver sprunget over (og hvilke du løber på alligevel), om den lange tur bliver gennemført, om de
rolige ture er rolige nok, og om hvilepulsen stiger. Det hele er regnet deterministisk i `src/insights.js`, og
hver knap ændrer kun det, den siger (fx "Flyt løb fra onsdag til torsdag"). Det vigtigste fund vises også på
"I dag".

Streak, deling og kendte løb: "I dag" viser "N uger i træk" (uger med logget træning, løb eller andre pas), og
Overblik har en streak-flise. "Del ugen" (på I dag ved Ugen og på Overblik) tegner et billede af ugen på telefonen
(1080 × 1350: km mod planen, dagene, streak, ACWR, andre pas, dage til løbet, dagens linje) og åbner delingsarket;
kan telefonen ikke dele filer, gemmes billedet som PNG. Intet sendes til en server. I spørgeskemaets første trin kan man
vælge et kendt løb (Hammer Trail, Mols Bjerge Trail, Trailman, Hærvejsmarathon, Copenhagen Marathon, Kullamannen,
Lidingöloppet Ultra) og en distance; datoen skriver man selv, for den skifter hvert år. "Find løb nær mig" beder om
placering (kun ved tryk, aldrig automatisk) og sorterer listen efter afstand. Der findes ingen åben løbskalender,
appen kan slå op i, så listen er kurateret, og egne løb tastes bare i feltet.

Motivation og form: "I dag" har hver dag én linje, der passer til dagens type (hvile, rolig, hård, lang, styrke,
løbsuge), og i starten af en ny uge en opsummering af sidste uge (km mod planen, andre pas, ACWR, søvn) med én
sætnings dom. Overblik viser "Form for din alder" og "Fitnessalder": VO2 max fra Garmins rapport, ellers anslået fra
hvile- og makspuls med alderskorrektion, sat mod Cooper Institutes normer for alder og køn. Tallet er et estimat.

Fremgang → Overblik: tryk på fanen Fremgang for en side med dine tal: denne uge mod planen,
snit sidste 4 uger, ACWR nu, længste tur, andre pas, hvor meget af planen du har ramt, og søvn, hvilepuls, VO2 max og
vægt, når loggen har dem. Under tallene: km pr. uge mod planen, ACWR over tid med det grønne bånd, måned for måned fra
uret, søvn og hvilepuls som kurver, og de mønstre appen har fundet. Logoet øverst fører altid til forsiden.

Strava-forbindelse: under Indstillinger → Data → Strava trykker du "Forbind Strava" (kræver login). Derefter henter appen dine ture
selv, hver gang du åbner den: de sidste 120 dage første gang, og alt nyt siden sidst bagefter, gennem den samme
dublet-tjek som filimport. Garmin sender automatisk til Strava, når de er koblet sammen i Garmin Connect
(Indstillinger → Tilsluttede apps → Strava). Søvn, hvilepuls, HRV og VO2 max har Strava ikke, dem henter du stadig
som Garmin-rapporter.

Opsætning (én gang): opret en API-app på strava.com/settings/api med "Authorization Callback Domain" =
`ultra-lime-nu.vercel.app`; læg Client ID og Client Secret i Vercel som `STRAVA_CLIENT_ID` og `STRAVA_CLIENT_SECRET`
(Secret); kør `supabase/strava.sql` i Supabase → SQL Editor (tabellen `strava_tokens`, kun serveren kan læse den);
redeploy. `SUPABASE_SERVICE_ROLE_KEY` skal være sat. Tokens og Client Secret når aldrig browseren.

Log andet end løb: tryk på en dag og vælg Løb, Styrke, HIIT, Cykling eller Andet. Pas uden km gemmes med minutter og
RPE og tæller i ugens belastning som minutter × RPE med halv vægt i forhold til løb (en time HIIT ved RPE 8 vejer som
8 km rolig tur), så ACWR ser hele ugen. Dagen får et ✓ på "I dag", i planen og i loggen, og en styrkedag er først
"gjort", når styrken er logget. Garmins "Strength Training"- og HIIT-rækker importeres nu også fra Activities.csv.

### FIT-filer direkte fra uret

Indstillinger → Hent fra filer læser også urets egne FIT-filer (uret som drev → GARMIN → Activity), også når telefonen har
omdøbt dem. En tur, uret aldrig fik afsluttet (den tæller i urets dagstotal, men kan ikke åbnes eller synkroniseres),
regnes ud fra urets målinger: km, tid fra urets start/stop, gennemsnitspuls og højdemeter. Beskeden siger, at turen er
genskabt. Kommer den senere fra Strava, bliver den ikke en dublet.

### Garmin direkte (hvilepuls, søvn og HRV)

Indstillinger → Garmin: lav en personlig API-nøgle i Garmin Connect (Indstillinger → Personal API, op til 1 år) og sæt den ind.
Serveren (`api/garmin.js`) tjekker nøglen hos Garmin og gemmer den i tabellen `garmin_keys`, som kun serveren kan læse.
Nøglen kommer aldrig tilbage til browseren. Derefter hentes hvilepuls, søvn og HRV dag for dag, hver gang appen
åbnes (første gang 120 dage). Tallene går samme vej som en Garmin-rapport: dag for dag på Overblik og som ugesnit i
loggen, og tal, du selv har skrevet, bliver stående. Ture kommer stadig fra Strava.

Opsætning: kør `supabase/garmin.sql` i Supabase → SQL Editor. Der skal ikke sættes noget i Vercel ud over det, Strava
allerede bruger (`SUPABASE_SERVICE_ROLE_KEY`). Nøglen må ikke ligge i Vercel som fælles variabel: den åbner én
Garmin-konto, og appen har flere brugere.

### Garmin-aktiviteter og pulszoner

Pulszonerne er pulsreserve (Karvonen), ligesom Garmin og Strava med "% af pulsreserve": hvilepuls + en procent af
forskellen op til makspuls. Med hvilepuls 49 og makspuls 186 er grænserne 131, 145, 159 og 172, og rolige ture har
loft ved 145. Uden hvilepuls i profilen bruger appen % af makspuls. Zonetabellen, dagens råd, sessionernes pulstal,
Overblik og træneren regner alle sammen.

Garmins Activities.csv (connect.garmin.com → Aktiviteter → Alle → Eksportér CSV) kan lægges ind oven på Strava. Et pas,
appen allerede har fra Strava, bliver ikke en dublet: det får bare den puls, makspuls og stigning, Strava-kopien
manglede. Indendørs pas (cykling, trappemaskine, MMA, cardio), hvor Garmin skriver bevægelsestid 0, tæller med deres
samlede tid. Stigning læses fra "Total Ascent" (også "1,091"), og løbebåndsture markeres som løbebånd.

Pulszoner-kortet under Indstillinger viser den højeste puls, målt på et løb det seneste år. Én enlig top, mere end 4 slag over
den næste, springes over som fejlmåling. Er den målte højere end makspulsen i brug, kan du bruge den med ét tryk.
Overblik viser "Pulszoner pr. uge": løbeminutter pr. uge efter hvert løbs gennemsnitspuls, rolig under 70 %,
Z3 70–80 %, Z4–Z5 derover, og andelen roligt de sidste 4 uger mod målet på cirka 80 %. Garmins eksport har
ikke tid i zoner pr. pas, så et løb tæller helt i zonen for sit gennemsnit. Træneren får de samme tal.

Kroppen ud over løbet: i spørgeskemaet vælger du, hvad du vil med kroppen (holde vægten, tabe dig, bygge muskler
eller være fit), hvor mange styrkepas du vil have om ugen (0–3), og hvilket udstyr du har (ingen, håndvægte/elastik
eller fitnesscenter). Appen lægger styrkedagene på dage uden lang tur og bygger pas af syv bevægelser (squat, hoftebøj,
ét ben, pres, træk, core, læg) med tegninger og én sætning teknik pr. øvelse. Dosis følger planens fase: let i
genopbygning, tungt og kort i opbygning, vedligehold i ultra-prep, let i nedtrapning, intet i løbsugen. Vil du bygge
muskler, får du et sæt mere og 8–12 gentagelser; vil du tabe dig, får du flere gentagelser og kortere pauser.

Kosten følger dagen: "I dag" viser kcal, protein, kulhydrat og fedt for dagens type (lang tur, hård session, rolig
tur, styrke, hvile) og fire måltidsforslag, der passer til din kost og dine intolerancer. Forslagene skifter fra dag til
dag ("Andre forslag" giver nye), måltidet før og efter dagens pas er markeret, lange ture får en linje om mad og drikke
undervejs, hvert måltid viser sin proteinmængde, og en linje nævner sæsonens grønt. Vægttab er max 0,5 kg/uge og
aldrig under 1,15 × hvilestofskiftet. Hele ugens tal står under Indstillinger → Kost, programmet under Indstillinger → Styrke, og
AI-træneren kender både kropsmål, styrkepas og dagens kosttal.

Trænerplan eller beregnet plan: er trænerens uger slået til (Indstillinger → Start), viser appen dem som de er med faste datoer,
og "I dag" og "Plan" skriver "· trænerplan". Spørgeskemaet og et anvendt AI-forslag slår trænerplanen fra og bygger i
stedet en plan fra din startdato. Sker det for trænerens løb, siger appen det med rødt på "I dag" og "Plan", og ét tryk
på "Brug trænerplanen" skifter tilbage; i spørgeskemaets sidste trin ligger trænerplanen som første kort.

Under Indstillinger → Data → Hent fra filer kan du vælge alle filerne på én gang, også Garmins rapporter (Rapporter → vælg rapport → 1 år →
Eksportér). Appen forstår daglige, ugentlige og månedlige rækker og lægger tallene i loggen pr. uge:

| Rapport | Bliver til |
|---|---|
| Activities.csv (Aktiviteter → Eksportér CSV) | km, ture, puls og tempo pr. uge; base, ACWR, mønstre og planforslag |
| Sleep.csv (Rapporter → Søvn) | søvn i timer |
| Average Heart Rate / en tabel med "Resting" | hvilepuls (bruges af trænerrådet) |
| VO2 Max, HRV Status, vægt, stress, Endurance Score | VO2 max, HRV, vægt, stress, endurance score (bruges af træneren og fundene) |
| Average Pace, Average Speed, Total Distance, Total Activity Time, Fitness Age, Training Status, FTP | springes over med besked – tempo, distance og tid kommer fra turene, og tekstfelter kan ikke bruges |

Alle filer er valgfrie: kun aktiviteter er nok til base, ACWR, mønstre og planforslag. Resten lægger til.
Importerede tal er markeret med ⌚ i loggen, og et tal du selv skriver, vinder altid.

Excel virker også (.xlsx): en Garmin-fil du har åbnet og gemt i Excel, eller din egen log med kolonnerne Dato, Km og
gerne Tid og RPE. Hvert ark i arbejdsbogen læses for sig og behandles som en CSV-fil; ark med noter springes over.
Datoer og tider læses som Excel viser dem. Gamle .xls-filer skal først gemmes som .xlsx.

Har du hentet dine ture fra Garmin eller Strava (Indstillinger → Data → Hent fra filer), kan træneren også forme planen: "Foreslå plan ud fra
mine tal" sender de sidste 12 uger fra uret (km, ture, længste tur, puls, tempo) med, og AI-træneren foreslår top,
niveau, løbedage, lang tur-dag og base. Appen viser forskellen, bygger selv planen af tallene, og intet ændres,
før du trykker Anvend.

Samme sted kan du spørge en AI-træner, der får dine tal som kontekst – aldrig navn eller e-mail. Den kører som
en Vercel-funktion (`api/coach.js`) og kræver én API-nøgle. Vælg én af tre udbydere og sæt nøglen under
Vercel → projektet → Settings → Environment Variables, og redeploy:

| Udbyder | Miljøvariabel | Standardmodel | Noter |
|---|---|---|---|
| OpenCode Zen (https://opencode.ai/zen) | `OPENCODE_API_KEY` | `glm-5.3-flash` | AI-gateway, betaling efter forbrug. Claude-modeller (`claude-…`) og GLM/Kimi/MiniMax/Qwen på samme nøgle. |
| Z.ai direkte (https://z.ai) | `ZAI_API_KEY` | `glm-5.3-flash` | GLM-modellerne fra producenten. |
| Anthropic (https://console.anthropic.com) | `ANTHROPIC_API_KEY` | `claude-opus-5` | Claude direkte. |

Modellen skiftes med `COACH_MODEL`, fx `glm-5.1`, `kimi-k2.6` eller `claude-sonnet-4-6`. Er flere nøgler sat,
vælger `COACH_PROVIDER=opencode|zai|anthropic`. Formatet følger modelnavnet: `claude-…` går via Messages-API'et,
alt andet via chat completions. Uden nøgle viser appen en venlig besked i stedet for en chat; findes modellen ikke
hos udbyderen, står det i chatten.

Samtalen gemmes kun på enheden. Ikke lægefaglig rådgivning.

## Robusthed og Play Store

`bash scripts/test-all.sh` kører alle tests: røgtest over hele appen (alle faner, dansk og engelsk, 360/390/1280 px),
ødelagte data, fejlgrænsen, Garmin, FIT og resten. En fejl i én skærm viser et kort med "Prøv igen", aldrig en hvid
side, og ødelagte data renses ved indlæsning. Indstillinger → Konto → Slet min konto sletter konto, skydata og forbindelser.
Tjeklisten til Google Play står i `docs/playstore.md`, udkastet til privatlivspolitik i `docs/privacy-draft.md`.

