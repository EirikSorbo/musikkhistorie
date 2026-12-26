# Populærmusikkhistorie – pensum-app

En webapp for et kuratert musikkhistorie-pensum (MUR114). Læreren bygger og
vedlikeholder innholdet; klassen utforsker det, og kan *justere* det ved å
stemme frem de viktigste artistene og foreslå det de mener mangler.

Ingen innlogging for studentene – de åpner bare lenken og bidrar.

---

## Funksjoner

- **Utforsk pensumet** — «Det store bildet» samler inngangene:
  - **Slektstre** (bundlede bånd): sjangrene fra røtter til i dag på tiårslinjer,
    med klikkbare *koblinger* mellom dem (hvordan én sjanger påvirket den neste).
    Treet bor i Firestore og redigeres av læreren i tre-editoren.
  - **Sjangerhistorier**, **sjangerbeskrivelser** i tre nivåer (meta/main/sub)
    og **koblingsbeskrivelser** for hver strek i treet.
  - **Tidslinje**, **varmekart** og **sjangerhimmel** (stjernekart), pluss
    tiårskontekst (samfunn + teknologi) og teknologikort.
  - **Referanser**: alle kildene appen bygger på, samlet og gruppert etter
    hovedkilde (utledet av dataene, ikke vedlikeholdt for hånd).
- **Finn artister**: søk og filtrer på sjanger, metasjanger, tiår og instrument;
  «dagens artist».
- **Foreslå artist / innovasjon** (justering av pensumet) med navn, årstall,
  kjønn, sjanger, instrument, geografi, begrunnelse, verk, musikkeksempler,
  bilde og kilder. Nye forslag venter på lærergodkjenning.
- **Endringsforslag**: studenter kan foreslå endringer på eksisterende artist-,
  teknologi-, sjanger- og tiårskort; læreren godkjenner/avviser felt for felt.
- **Stem frem**: studenter markerer forslag som «svært relevant».
- **Visning**: presentasjonsmodus for lerretet (nivåer, hurtigtaster,
  YouTube-avspilling) og **kjøreplaner**: lagrede rekker av stopp som spilles
  fra et oversiktskort, med «neste», klokke og «spill alle lytteeksemplene».
  Læreren bygger en plan ved å velge «Bygg på» i Visning-vinduet: så legger
  visningsknappen på kortene, plussknappen på radene og tasten + kortet rett
  inn med ett klikk (pille nede til venstre viser planen, Ferdig avslutter).
  **Lerret på annen skjerm** (skjermknappen i verktøylinja, v6.50): et eget
  lerretvindu på prosjektoren følger lærerens vindu over en BroadcastChannel
  (kort, nivå, rulling, svart skjerm; lyden fra lerretet). Slektstreet vises
  i en ramme på lerretets forside (beholder fullskjermen), med samme utsnitt. **Private notater**
  (tasten P) til artist-, sjanger-, innovasjons- og tiårskort vises bare i
  lærerens vindu og lagres i samlingen `notater`, som bare læreren leser.
  **Påminnelser** (v6.70) legges inn per kjøreplan i editoren: et antall
  minutter etter at planen ble startet, eller et klokkeslett. De dukker opp
  som kort øverst på lærerens skjerm til de lukkes, eventuelt også på
  lerretet, og navn på artister og sjangre blir lenker. Lagres i `notater`
  (`paminnelser:<planId>`, js/visning/paminnelser.js). Tasten R legger inn
  en rask påminnelse som bare gjelder visningen som går (sessionStorage),
  også i fri visning: tidsknapper for hvert tiende og femtende minutt opp
  til 120 (kvarterene med halvfet tekst i dagens farge)
  og to for «2 min før hel time» som legges rett inn med teksten «Pause om
  2 minutter» og «Timen er over om 2 minutter», også på lerretet
  (v6.74–6.76, erstatter den faste lista for fri visning fra v6.72). En lenke i påminnelsen åpner kortet og lukker
  påminnelsen. Tasten O viser planens oversikt oppå stoppet uten å flytte
  posisjonen, med det som er gått gjennom haket av og «her er dere» ved
  stoppet som vises (v6.80).
  «Ta opp» logger alt læreren åpner. Editoren har søk, dra og slipp og
  «Husk visningen» per stopp. Tasten N i visningen åpner «Navn fra timen»:
  en artist som kom opp, og hvem som foreslo den, lagres til oppfølging på
  Skrivebordet på lærersiden (samlingen `timeforslag`, bare læreren).
- **Lytteeksempler** spilles i appens egen spiller overalt (ikke i ny fane),
  med starttidspunkt, «Kopier lenke» og knappene for kjøreplan og utskrift;
  «Åpne på YouTube» står som reserve for videoer som ikke kan bygges inn.
  «Spill alle» i spillelistene spilles som kø i samme spiller. Tasten L
  spiller det første lytteeksempelet til artisten som vises; S åpner søket.
  Starttiden settes i feltet «Start» i lytteeksempel-raden (redigering og
  forslag) og lagres i selve YouTube-lenka som `t=…s`.
- **Utskrift**: studentene velger kort (artister, sjangre, tiår, innovasjoner …)
  med skriverikonet i kortenes tittellinje, eller tar en hel kjøreplan eller
  en hel metasjanger (sjangrene, artistene og tiårene følger med, og kan hukes
  bort én og én), eller tar med enkelte lytteeksempler fra spilleren, og får
  et hefte i A4 med forside, innholdsfortegnelse, tidslinje og lytteliste
  med QR-kode, som nettleseren lagrer som PDF.
  Skriverikonet i toppmenyen viser utvalget som en liste (ta ut, dra for
  rekkefølgen, tøm). Utvalget bor i nettleseren og kan sendes til en annen
  enhet som lenke eller QR-kode. (Midlertidig skjult for studentrollen,
  bryteren `utskrift` i `js/felles/feature-flags.js`.)
- **Mine lister** (v7.60): studentene samler kort og lytteeksempler i egne
  lister, med bokmerket i kortenes tittellinje, i spilleren, på artistradene og
  i spillelistene. Bokmerket i toppmenyen åpner vinduet: lage, gi nytt navn,
  flytte, ta ut (med Angre) og slette. Listene ligger bare i nettleseren
  (localStorage `pensum-lister`), aldri i Firestore. «Ta kopi» lagrer dem som
  en fil, og «Hent fra kopi» fletter dem inn uten å slette noe. En post er en
  vis-adresse (`artist:<id>`, `yt:<video>`) med navnet ved siden av, så et
  skjult eller omdøpt kort står igjen som «ikke tilgjengelig nå».
  `js/egne/egne-lager.js` er det eneste stedet som vet hvor listene ligger.
  Skjult for studentrollen til læreren slår på «Mine lister» i «Synlig for
  studentene» (bryteren `egneLister`).
  En liste kan brukes videre (v7.61). **Spill av** har en egen kø i spilleren,
  så hver låt starter på sitt tidspunkt. En sperret video hoppes over, og er
  YouTubes API blokkert, får YouTube resten av lista som kø. **Skriv ut** gjør
  lista til utvalget på utskrift.html. **Del** lager en lenke som inneholder
  hele lista (`index.html#liste=…`, `js/egne/egne-lenke.js`), så ingenting
  lagres hos oss, og mottakeren velger selv om den skal lagres. Lister som gir
  over 6000 tegn, deles som fil. Bokmerket på en time i «Fra timene» lagrer den
  som liste.
  Fanen **Sett og hørt** (v7.62) viser kortene studenten sist hadde åpne, og
  lytteeksemplene som er merket som hørt. Et kort er sett når det har stått
  øverst i to sekunder, og «Hørt» trykker studenten selv, i spilleren eller på
  raden i spillelistene. «Hva mangler jeg?» teller begge per metasjanger og per
  tiår, og åpner en liste over det som mangler. Kort som er sett, har en dempet
  hake i Finn artister. Historikken ligger for seg selv i nettleseren
  (localStorage `pensum-historikk`), følger med i «Ta kopi», men aldri i en delt
  liste. Studenten kan slå den av og tømme den. Det en innlogget lærer åpner,
  registreres aldri (`erStudent` i `js/felles/rolle.js`).
  Fanen **Notater** (v7.63) samler det studenten har skrevet på kortene og i
  spilleren. Notatarket i tittellinja åpner et felt som lagrer av seg selv
  (inntil 2000 tegn, ett notat per kort). Er «Spør om dette i timen» huket av,
  står notatet øverst i fanen, og alle spørsmålene kan kopieres samlet.
  Notatene ligger for seg selv i nettleseren (localStorage `pensum-notater`),
  følger med i «Ta kopi», men aldri i en delt liste, og læreren ser dem ikke. I
  utskriften er «Notatene mine» et eget valg som er av til studenten huker det
  på.
  **Øv** på en liste (v7.64) viser ett kort om gangen med navn og bilde.
  Studenten tenker etter, snur det for å se oppsummeringspunktene, og svarer
  «Kan» eller «Usikker». Det usikre kommer igjen til slutt i runden og først
  neste gang. Bare artister, sjangre og innovasjoner med punkter er med, og
  vinduet sier hvor mange som ble hoppet over. Svarene hører til kortet, ikke
  til lista (localStorage `pensum-oving`), og følger med i «Ta kopi». Øvingen
  har egen bryter (`oving`), så den kan slippes fri uten at punktene vises på
  kortene.
- **Quizer** (v7.65, bare læreren): flisen «Quizer» samler alle quizene under
  sjangrene. «Lag oppdrag» gir en ferdig tekst til en KI med reglene, formatet
  og det pensumet sier; svaret limes inn i importen, som også tar flere filer på
  en gang. Hvert spørsmål godkjennes for hånd, og en KI kan svare uten å se
  fasiten, så avvik merkes. Filformatet er Razzias, med et tillegg
  (`historieapp`) Razzia hopper over, så én quiz virker i alle formene. Lagres i
  samlingen `quizer`, ett dokument per quiz og ett med oversikten. Koden ligger
  i `js/quiz/` (modellen og lagringen) og `js/laerer/quiz-*.js` (vinduene).
- **Quiz i timen** (v7.66): «Spill i timen» på en quiz viser en kode og en
  QR-kode på lerretet, og studentene blir med på `quiz.html` med et kallenavn.
  Poengreglene er Razzias (`js/quiz/razzia-poeng.js`, MIT). Spillet går gjennom
  Realtime Database (`js/quiz/spill-lager.js`, reglene i `database.rules.json`),
  uten innlogging på mobilene. Fasiten sendes først når tiden er ute, og navn og
  svar slettes når runden er over. «Med håndsopprekning» virker uten nett.
  En quiz kan være et stopp i kjøreplanen (`quiz:<id>`, v7.67), som studentene
  hopper over. Bilder og lyd kan ligge på nett eller bare på lærerens maskin
  (`js/quiz/quiz-medier.js`). De siste velges når runden starter og lastes ikke opp.
- **Quiz alene** (v7.68, `js/quiz/solo.js`): «Åpne for studentene» på en klar quiz
  legger den i lista bak Quiz-ikonet i toppmenyen, på sjangerkortet og i søket.
  Studenten svarer med alternativer, skriver svaret (små skrivefeil godtas) eller
  viser fasiten og dømmer selv, med klokke om den vil. Runden kan settes på pause.
  Resultatene ligger bare i nettleseren og følger med i kopien i Mine lister.
  Lista er `content/apneQuizer`, som følger samlepakken. Skjult for studentene
  til «Quiz» slås på i «Synlig for studentene».
- **Duell** (v7.69, `js/quiz/duell.js` og `duell-modell.js`): to studenter tar en
  åpen quiz mot hverandre, hver på sin mobil. Den ene starter fra quizen og viser
  en kode og en QR-kode, den andre skanner. Et riktig svar gir 1000 poeng med en
  gang og 500 i siste liten, og ved tallsvar får den nærmeste 800. Begge mobilene
  regner ut stillingen selv av det som ligger i Realtime Database, så duellen
  tåler at den ene mister nettet. Egen bryter, skjult fra start.
- **Sanntid**: alle ser endringer umiddelbart (Firebase Firestore).
- **Lærermodus** (Google-innlogging): Skrivebord med arbeidsflyt-innboks og
  sjekk-fremdrift per innholdskategori, Oversikt over pensumets form og hull,
  sjangertre-editor (opprette/endre/slette sjangre og metasjangre — navnebytter
  og slettinger planlegges og skrives atomisk), innholdsredigering
  (beskrivelser/historier/koblinger/varmekart), godkjenn/avvis/prioriter/
  skjul/rediger og import/eksport (JSON).

---

## Arkitektur

Fem sider med felles datalag. Rene HTML/JS ES-moduler uten byggesteg.

```
index.html            Forside: Det store bildet, Finn artister, dagens artist
student.html          Studentside: foreslå artist
teacher.html          Lærerside (Google-innlogging): Skrivebord, Oversikt, admin
tre.html              Slektstre-siden (bundlede bånd)
utskrift.html         Utskrift: studentens eget hefte av valgte kort (PDF via nettleseren)
quiz.html             Mobilen i quizen i timen og i duellen: kode og kallenavn, uten klassekode og pensum
css/styles.css        Styling; HELE utseendet styres av variablene i :root øverst (se «Design»)
css/utskrift.css      Heftet på skjerm og papir (@page, sidebrytinger)
js/                   Modulene, i mapper etter område (alle filene: MODULKART.md)
  landing.js …        Én fil per side rett i js/, pluss gate, load-guard og version
  firebase-config.js  Firebase-nøkler + lærer-e-poster  ← DU FYLLER INN
  utforsk/            Utforsk: Det store bildet, tiår, sjangre, varmekart, søk …
  sjangre/            Sjangermodellen, sjangerkortet og slektstreet
  visning/            Presentasjonsvisningen og kjøreplanene
  laerer/             Lærersiden
  forslag/            Endringsforslagene
  utskrift/           Heftet
  ui/                 Byggeklosser for skjermen (kort, lister, modaler, spilleren)
  data/               Firestore, den delte dataroten og appens tilstand
  felles/             Hjelpere og vokabular som flere deler av appen bruker
  vendor/             Tredjepartskode (QR-koder)
MODULKART.md          Alle filene i js/, én linje hver, laget av tools/modulkart.js
tests/                Enhetstester (node --test), regeltester og nettlesertester (emulator)
tools/                check-imports, find-stale-refs, importkart, modulkart,
                      check-versjon, seed-genealogy, build-genealogy-doc, dump-genre-fixture
firestore.rules       Sikkerhetsregler for databasen
database.rules.json   Regler for Realtime Database (quizen i timen og duellen)
bump.sh               Setter ?v=…, importkartet og modulkartet fra js/version.js
```

Modulkartet ([MODULKART.md](MODULKART.md)) viser hver fil med tittellinjen fra
innledningen øverst i fila, og reglene koden holder seg til. Det lages av
`tools/modulkart.js` (kjøres av `./bump.sh`), og pre-push-kroken og GitHub
stopper et kart som ikke stemmer med filene, så det kan ikke gå ut på dato.

**Datamodell (Firestore):** samlingene `artists`, `config` (`teacherChecks`),
`decades`, `genreDescriptions` (nivåfeltene meta/main/sub + `story` =
sjangerhistorien), `edgeDescriptions` (koblingstekster, doc-ID `fra__til`),
`content` (innholdssider + varmekart + **`content/genealogy` = hele
sjangertreet**, ett dokument), `tech`, `podcasts` og `pendingEdits`. Alt
pensuminnhold bor i Firestore — ingen fallback-tekster i koden, og heller ingen
kopi av sjangertreet: `js/sjangre/genre-model.js` leser `content/genealogy` og avleder
vokabularet. Artistfeltene er definert i `js/data/artist-schema.js`. Bare forslag
med `status: "active"` som ikke er lærer-skjult (`priority: -1`) vises for
studenter.

---

## Viktighetsgraden

Hver artist har en grad: Viktigst (3), Viktig (2), Mindre viktig (1) eller
ingen (0). «Skjult for studentene» er et eget felt (`hidden`, v6.86), ikke en
grad: før var det grad -1, og den gamle verdien leses som skjult til læreren har
flyttet den over med knappen på Skrivebordet (`erSkjult` i
`js/felles/limits.js`). Det er forarbeid til flere sett med grader (lærer,
studenter, KI), som er planlagt, skal kunne vises for studentene og få en egen
bryter under «Synlig for studentene». Filterknappene i Artister-vinduet og
lærerlista setter ett felles nivå for appen (`js/ui/viktighet.js`, v6.85),
trinnvis: viktigst; viktig og viktigst; alle med grad. Artister uten grad er ute
når et nivå er valgt. Nivået gjelder artistlista og alle spillelistene som lages
av artistene, og en firkant midt i toppfeltet viser symbolet (klikk slår av).
Det står i localStorage, og gjelder bare når graden er synlig: alltid for
læreren, for studentene når «Viktighetsgraden» er på under «Synlig for
studentene». Fargene: viktigst i dagens farge, viktig i blekk, mindre viktig i
grått.

## Design

Utseendet styres fra `:root`-blokka øverst i `css/styles.css` (samlet v6.59):

- **Palett** (`--green-600`, `--amber-700` …): rå fargeverdier.
- **Roller** (`--surface`, `--text`, `--accent`, `--prio-1-bg`, `--tag-genre-bg`, `--icon-tiar` …):
  hva fargene brukes til. Reglene bruker bare disse.
- **Form:** skrift (`--font-body/-display/-mono`), hjørner (`--radius-2xs` til
  `--radius-2xl`, `--radius-chip`, `--radius-pill`), skygger (`--shadow-*`) og lag (`--z-*`).

Et nytt design er derfor i hovedsak endringer i den blokka. `--icon-mono` gjør
alle kortikonene ensfargede. Skriftene lastes i `<head>` på de fem HTML-sidene.
Sjangerfamilienes farger bærer mening og står i dataene, ikke her.
`tests/unit/design-variabler.test.js` feiler hvis noen skriver fargekoder eller
skriftnavn utenfor `:root`, eller bruker en variabel som ikke finnes.

**Fargerotasjon (v6.71):** aksentfargen bytter hver dag, lik for alle, i fast
runde: rød, skoggrønn, petrol, koboltblå, fiolett, plomme. `js/farge.js` (et
klassisk skript i `<head>`) setter `data-farge` på `<html>` etter lokal dato,
og blokkene `:root[data-farge="…"]` i `styles.css` setter aksentskalaen
(`--accent-50` til `--accent-700` og `--accent-rgb`). Logoen tegnes med
`<svg><use href="img/logo.svg?v=…#logo">`, så etiketten følger fargen.
`?farge=kobolt` i adressen viser en bestemt farge for å prøve. En ny farge er
et navn i `FARGER` og en blokk i stilarket. Vakttesten krever at listene er like,
og at hver farge har minst 4,5:1 mot hvitt.

## Oppsett av Firebase (ca. 5 minutter)

1. Gå til <https://console.firebase.google.com> og logg inn med Google-konto.
2. **Add project** → gi det et navn (f.eks. `pensum-musikkhistorie`) →
   du trenger ikke Google Analytics. Opprett.
3. I prosjektet: **Build → Firestore Database → Create database**.
   - Velg **Start in production mode** (vi legger inn egne regler).
   - Velg en region nær deg (f.eks. `eur3 (europe-west)`).
4. Hent web-nøklene: **Project settings (tannhjulet) → General →**
   **Your apps → Web (`</>`)**. Registrer en app (kallenavn, f.eks. `pensum`).
   Kopier verdiene fra `firebaseConfig`-objektet du får.
5. Lim dem inn i `js/firebase-config.js` (erstatt `DIN_API_KEY` osv.).

### Innlogging (Google for lærer + anonym for stemming)

6. Slå på Google-innlogging: **Build → Authentication → Get started →**
   **Sign-in method → Google → Enable**. Velg et støtte-e-postnavn og lagre.
   Slå samtidig på **Anonymous → Enable** i samme liste — appen logger hver
   student-nettleser inn anonymt (usynlig) og bruker uid-en som
   stemme-identitet. Uten Anonymous aktivert feiler stemming og innsending.
7. Sett din lærer-e-post **to steder** (samme adresse begge steder):
   - `js/firebase-config.js` → `TEACHER_EMAILS`
   - `firestore.rules` → funksjonen `isTeacher()`
8. Legg inn sikkerhetsreglene: **Firestore → Rules**, lim inn innholdet fra
   `firestore.rules`, og trykk **Publish**. VIKTIG: gjenta dette hver gang
   `firestore.rules` endres i repoet — fila og konsollen må være i synk.
   Quizen i timen (v7.66) bruker i tillegg **Realtime Database**: opprett den i
   konsollen med plasseringen Belgia (europe-west1), og lim inn
   `database.rules.json` under Rules. Adressen står i `js/firebase-config.js`.
9. Når appen ligger på en nettadresse (f.eks. GitHub Pages eller et eget
   domene), legg domenet til under **Authentication → Settings → Authorized
   domains** (f.eks. `historieappen.no`). `localhost` er godkjent fra før.

Appen er nå klar. Innhold legges inn i lærermodus eller importeres via en
innholdspakke-JSON (Innstillinger → Importer).

---

## Publisering (så klassen får en lenke)

Appen er ren HTML/JS uten byggesteg, så enhver statisk webhost funker.

**GitHub Pages:** push mappa til et GitHub-repo, gå til **Settings → Pages**,
velg `main`-branchen og rot-mappa. Du får en URL som
`https://ditt-brukernavn.github.io/repo-navn/`, eller et eget domene
(f.eks. `historieappen.no`) satt opp under **Settings → Pages → Custom
domain**. Husk å legge domenet til under Authentication → Authorized domains
(se punkt 9 over).

**Cache-busting:** ved hver endring, bump `VERSION` i `js/version.js` og kjør
`./bump.sh`. Den setter `?v=` på skript og stilark i HTML-sidene og skriver
*importkartet* (`tools/importkart.js`): én linje i hver side som gir hver modul
`?v=`. Importlinjene i `js/` står derfor uten versjon (`from "./ui.js"`), og en
ny versjon endrer bare HTML-sidene og `js/version.js`, ikke alle modulene. En
pre-push-hook (`.githooks/pre-push`, aktiveres med
`git config core.hooksPath .githooks`) nekter push hvis versjonene er i utakt,
hvis et importkart er utdatert, eller hvis en import har fått `?v=`.

---

## Klassekode (js/gate.js)

Alle fire sidene ligger bak en delt klassekode. Studenten skriver den inn én
gang per nettleser, eller åpner en lenke med koden i:
`https://historieappen.no/?kode=DEN-KODEN`. Koden fjernes fra adressefeltet
etterpå. Er koden godtatt, lagres det i `localStorage` under `pensum-klasse`.

**Hva dette er og ikke er.** Sperren holder nysgjerrige mennesker ute av
grensesnittet. Den beskytter *ikke* dataene: innholdet ligger fortsatt åpent i
Firestore (`allow read: if true`) for den som kjenner prosjekt-ID-en, og den
kan omgås av alle som kan bruke utviklerverktøy. Ekte tilgangskontroll krever
innlogging håndhevet i `firestore.rules`, eller App Check.

Sperren **feiler åpent** med vilje: `js/gate.js` legger til klassen
`pensum-locked`, og CSS skjuler innholdet av den. Lastes ikke fila, vises appen
som før. En lekkasje er å foretrekke framfor at klassen står låst ute i en time.

**Bytte kode** (generer nytt salt og hash, og øk `version` med 1 så alle må
skrive inn på nytt):

```bash
python3 - <<'EOF'
import hashlib, base64, secrets, unicodedata, re
passord = "tre-urelaterte-ord"          # ← sett inn den nye koden
norm = lambda s: re.sub(r"[^a-z0-9æøå]", "", unicodedata.normalize("NFC", s).lower())
salt = secrets.token_bytes(16)
print("salt:", base64.b64encode(salt).decode())
print("hash:", hashlib.pbkdf2_hmac("sha256", norm(passord).encode(), salt, 150000, 32).hex())
EOF
```

Lim `salt` og `hash` inn i `GATE`-objektet øverst i `js/gate.js`, øk
`GATE.version`, bump `VERSION` + kjør `./bump.sh`, og push. Hashen er offentlig
(repoet er offentlig), derfor 150 000 PBKDF2-iterasjoner — men frasen betyr
mest: bruk tre urelaterte ord, aldri et passord du bruker andre steder.

### Gjestekoden (v7.56)

En egen kode for folk du viser appen til. Den slipper gjesten forbi sperren
og inn i lærervisningen uten innlogging. Et vindu helt i starten sier at
ingenting lagres (én gang per fane):

- **Ingenting lagres.** All skriving går gjennom `js/data/store.js`, som
  avviser den i gjestemodus og viser «Gjestevisning: endringen ble ikke
  lagret.» Databasereglene avviser uansett skriving fra andre enn læreren.
- **Studentenes navn, kommentarer og koder er skjult** (`js/data/gjest.js`).
  Navn fra timene og de private notatene leses ikke.
- **Gjesten leser samlepakken** som studentene, ikke samlingene direkte.
- Logger du inn med Google i samme nettleser, gjelder ikke gjestemodusen.

Gi gjesten lenken `https://historieappen.no/teacher.html?kode=GJESTEKODEN`,
eller la dem skrive koden i sperren og trykke på lærerikonet. «Avslutt
gjestevisning» under Innstillinger glemmer koden. Gjestekoden lagres under
`pensum-gjest`, ikke `pensum-klasse`.

**Bytte gjestekoden** (stenger alle gjestene ute, studentene merker
ingenting): kjør skriptet over med den nye frasen, lim `salt` og `hash` inn i
`GJEST`-objektet i `js/gate.js`, øk `GJEST.version`, bump og push. Frasen skal
aldri stå i repoet. Lenketesten i `tests/e2e/gjest.spec.mjs` kjører bare når
`GJESTEKODE` er satt i miljøet.

---

## Testing

- **Enhetstester** (ingen avhengigheter): `npm test` — kjører `node --test`
  på ren logikk (normalisering, diff, grenser, linkify, importformat).
- **Regeltester** (Firestore-emulator): `npm run test:rules` — krever
  `npm install` (henter `firebase-tools` og `@firebase/rules-unit-testing`)
  og Java. Verifiserer at `firestore.rules` tillater/avviser riktig.
- **Nettlesertester** (v7.13, Playwright + Firebase-emulatoren):
  `npm run test:e2e` kjører hele appen i en nettleser mot emulatoren
  (prosjekt `demo-pensum`, firestore + auth) og klikker seg gjennom student-
  og lærerflytene i `tests/e2e/`: innsending, godkjenning, returflyten med
  kode, endringsforslag, Rediger og Ny artist, synligheten, plateselskapene,
  «Gi nytt navn», import, slides og en røykprøve av alle vinduene. Krever
  Java. Lokalt brukes Chrome som er installert; i CI Playwrights Chromium.
  Appen kobles til emulatoren bare på localhost med `?emulator=1`
  (`js/data/emulator.js`), og læreren logges inn med emulatorens
  testinnlogging, som ikke virker mot det ekte prosjektet.
- **Importsjekken**: `node tools/check-imports.js` finner brutte, ukjente og
  ubrukte importer, foreldreløse moduler, importringer (filer som importerer
  hverandre i ring) og videresending (en modul som eksporterer noe den selv
  har importert). Den kjører i pre-push-kroken og på GitHub sammen med
  testene.

---

## Vokabular og strukturakser

- **Sjangre og metasjangre** kommer fra sjangertreet i Firestore
  (`content/genealogy`, avledet i `js/sjangre/genre-model.js`) og redigeres av læreren
  i tre-editoren.
- **Tiår** (1900–2020) er `DECADES`-konstanten i `js/felles/limits.js`; treets egen
  akse utvides av seg selv når en sjanger settes på en ny rad.
- **Instrumenter** er `INSTRUMENT_GROUPS`/`INSTRUMENTS` i `js/felles/limits.js`
  (fast liste i koden — styrer nedtrekksmenyene i forslagsskjema og filtre).

---

## Sikkerhet – det du bør vite

- Studenter trenger ikke synlig innlogging: appen logger nettleseren inn
  **anonymt** (Firebase Auth) i bakgrunnen. Alle med lenken kan lese, foreslå
  og stemme.
- **Stemmene er uid-beskyttet:** Firestore-reglene tillater kun å legge til
  eller fjerne *sin egen* uid i stemmelista. Ingen kan røre andres stemmer
  eller fylle på falske. (Én person kan fortsatt stemme fra flere
  nettlesere/inkognito — «én stemme per person» krever ekte innlogging.)
- Lærerfunksjoner (godkjenn, skjul, slett, endre grenser) krever innlogging
  med en godkjent Google-konto. Sikkerheten ligger i `firestore.rules`, ikke i
  nettleseren – en student kan ikke utføre lærerhandlinger selv om de finner
  lærersiden, fordi databasen avviser det uten en godkjent konto.
- Alle studentleverte URL-er vaskes (kun `http/https`) før de settes inn som
  lenker/bilder, så `javascript:`-lenker ikke kan kjøre skript.
- Personvern: den anonyme uid-en er en pseudonym identifikator (ingen navn,
  e-post eller lignende). Navnefeltet i skjemaene er valgfritt og kan stå som
  «Anonym». Firestore-data lagres i EU-region.
- `firebaseConfig`-nøklene er ikke hemmelige (de ligger uansett i nettleseren),
  så det er trygt å legge prosjektet i et offentlig GitHub-repo.

---

## Utforske uten Firebase

Hvis `firebase-config.js` ikke er fylt ut, starter appen i **oppsettmodus**:
grensesnittet vises med standardoppsett så du kan se hvordan det ser ut, men
ingenting lagres før databasen er koblet til.
