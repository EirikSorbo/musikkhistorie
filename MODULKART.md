# Modulkart

Alle filene i `js/`, mappe for mappe. Teksten i hver rad er tittellinjen øverst i fila.
Kartet lages av `tools/modulkart.js` og skal ikke redigeres for hånd: endre innledningen
i fila og kjør `./bump.sh` (eller `node tools/modulkart.js`). Pre-push-kroken og GitHub
stopper et kart som ikke stemmer med filene.

179 filer i 13 mapper.

| Mappe | Innhold | Filer |
|---|---|---|
| `js/` | Sidene og oppsettet | 11 |
| `js/utforsk/` | Utforsk | 22 |
| `js/sjangre/` | Sjangrene og slektstreet | 14 |
| `js/visning/` | Visning | 23 |
| `js/laerer/` | Lærersiden | 14 |
| `js/forslag/` | Endringsforslag | 3 |
| `js/utskrift/` | Utskrift | 2 |
| `js/egne/` | Mine lister | 16 |
| `js/quiz/` | Quizene | 20 |
| `js/ui/` | Byggeklosser for skjermen | 18 |
| `js/data/` | Data | 17 |
| `js/felles/` | Felles hjelpere | 18 |
| `js/vendor/` | Tredjepart | 1 |

## Reglene koden holder seg til

- Bare `data/store.js` snakker med Firestore, og alle sidene leser de delte samlingene gjennom `data/shared-data.js`.
- Importer en funksjon fra fila som definerer den, ikke via en annen modul. `tools/check-imports.js` stopper videresending.
- Ingen filer importerer hverandre i ring. Utforsk-kjernen (`utforsk/explore-context.js`) åpner featurene gjennom `nav`, som `utforsk/explore.js` fyller, i stedet for å importere dem. `tools/check-imports.js` stopper importringer.
- Det `sjangre/genre-model.js` avleder av treet, byttes ut når treet lastes (live bindings), og det samme gjelder `opts` i `data/app-state.js` og `nav` i `utforsk/explore-context.js`. Les dem ved kall-tid, aldri i en konstant på modulnivå.
- Alt pensuminnhold bor i Firestore. `sjangre/genealogy-data.js` er frøet (treet slik det sto i v4.47) og leses bare av `tools/` og `tests/`; `tools/check-imports.js` stopper en import av det i appen.
- Importlinjene står uten `?v=`. Versjonen settes i importkartet i HTML-sidene når `./bump.sh` kjøres.
- Hver fil begynner med en innledning. Tittellinjen i den er det som står i dette kartet.

## `js/` Sidene og oppsettet

Én fil per HTML-side (landing, student, teacher, tre med tre-page, utskrift), sperrene hver side laster først (gate, load-guard), appversjonen og Firebase-oppsettet.

| Fil | Hva den gjør |
|---|---|
| `farge.js` | FARGEROTASJON — dagens aksentfarge, satt før siden tegnes |
| `firebase-config.js` | FIREBASE-KONFIGURASJON |
| `gate.js` | KLASSEPASSORD — enkel sperre foran appen |
| `landing.js` | FORSIDEN (index.html) — Utforsk, dagens artist, artistsøket og stemmene |
| `load-guard.js` | LAST-VAKT — feilmelding når Firebase ikke laster |
| `student.js` | STUDENTSIDEN (student.html) — foreslå en artist, og lever et returnert |
| `teacher.js` | LÆRERSIDEN (teacher.html) — innlogging, oppstart og abonnementer |
| `tre-page.js` | SLEKTSTRESIDEN (tre.html) — oppkoblingen: treet, sjangerkortene og dataene |
| `tre.js` | SLEKTSTRESIDEN (tre.html) — velger rendereren; resten bor i tre-page.js |
| `utskrift.js` | UTSKRIFTSSIDEN (utskrift.html) — panelet, søket og heftet (v5.56) |
| `version.js` | APPVERSJONEN — vises i appen og gir ?v= til filene (cache-busting) |

## `js/utforsk/` Utforsk

Det store bildet, tiårene, sjangrene, varmekartet, tidslinja, Lytt, Instrumenter, referansene, søket og ?vis=-ruteren. explore.js kobler dem sammen, og explore-context.js er limet de deler.

| Fil | Hva den gjør |
|---|---|
| `explore-apne.js` | DELT ÅPNER + ?vis=-RUTER (v5.22) |
| `explore-context.js` | DELT KJERNE FOR UTFORSK-MODULENE |
| `explore-decade.js` | TIÅR: Teknologi / Samfunn / Musikk |
| `explore-innhold.js` | INNHOLDSSIDER, SJANGERHISTORIER, HUB & SJANGERHIMMEL |
| `explore-instrument.js` | INSTRUMENTER — utvikling per instrumentgruppe |
| `explore-lytt.js` | LYTT — spillelistene samlet (v6.07, strukturgjennomgangen U7) |
| `explore-metaoversikt.js` | METASJANGER-OVERSIKTEN (v5.94) — én side per aktiv metasjanger i visningen |
| `explore-modals.js` | MODAL-MARKUP FOR UTFORSK-SIDENE |
| `explore-plateselskap.js` | PLATESELSKAPENE — oversikten og kortet for hvert selskap (v6.37) |
| `explore-referanser.js` | REFERANSER: alle kildene appen bygger på, samlet |
| `explore-search.js` | SØK — visning og ruting |
| `explore-sjanger.js` | SJANGRE OG UNDERSJANGRE |
| `explore-sjangerperioder.js` | SJANGERPERIODER — kortet i «Det store bildet» (v5.20) |
| `explore-tech.js` | TEKNOLOGI — innovasjonskortene (liste og detalj) |
| `explore-tidslinje.js` | TIDSLINJE: når var artistene aktive? |
| `explore-timer.js` | FRA TIMENE (v6.10, strukturgjennomgangen U1) |
| `explore-varmekart.js` | VARMEKART: mainGenre (rad) × tiår (kolonne) |
| `explore-visningssider.js` | VISNING — SPESIALSIDENE FOR VISNINGSMODUS (v5.96) |
| `explore.js` | UTFORSK — ORKESTRATOR |
| `heat-rows.js` | VARMEKART-RADER — aksen, radblokka og lærerens nivåvelger |
| `metaoversikt-modell.js` | METASJANGER-OVERSIKTEN — ren modell (v5.94) |
| `referanse-retting.js` | RETT KILDEN — blyanten på radene i Referanser (v7.35) |

## `js/sjangre/` Sjangrene og slektstreet

Sjangermodellen (treet bor i Firestore, og alt annet avledes av det), beskrivelsene, sjangerkortet, slektstreet, sjangerhimmelen og migreringen når en sjanger bytter navn.

| Fil | Hva den gjør |
|---|---|
| `constellation.js` | SJANGERHIMMELEN — stjernekart i slektstreets rekkefølge. |
| `genealogy-bundled.js` | SLEKTSTRE — BUNDLEDE BÅND |
| `genealogy-data.js` | SLEKTSTRE — RÅDATA (frøet) |
| `genealogy.js` | SJANGER- OG KOBLINGSKORTENE |
| `genre-descriptions.js` | SJANGERBESKRIVELSER — oppslag per nivå (INGEN innebygde defaults) |
| `genre-layout.js` | SJANGERTREETS LAYOUT — kolonnene regnes ut, ikke plasseres for hånd |
| `genre-migrate.js` | MIGRERING AV SJANGERTREET — planlegging, ikke skriving |
| `genre-model.js` | SJANGERMODELLEN — treets form, avledet ett sted |
| `genre-periods.js` | SJANGERPERIODER — ren datalogikk for «Sjangerperioder» i «Det store bildet» |
| `genre-picker.js` | SJANGERVELGER — nedtrekk + brikker (flervalg fra slektstreet) |
| `genre-validate.js` | VALIDERING AV SJANGERTREET |
| `gx-camera.js` | KARTKAMERA — panorering, zoom og pinch for slektstre-flatene |
| `heat-strip.js` | VARMESTRIPE — den glidende linja, delt mellom varmekartet og sjangerkortet |
| `sjanger-sentrale.js` | SENTRALE LYTTEEKSEMPLER FOR SJANGEREN (v7.28, brukerønske 2026-11-10) |

## `js/visning/` Visning

Presentasjonsvisningen på lerretet, kjøreplanene og Visning-vinduet bak presentasjonsikonet.

| Fil | Hva den gjør |
|---|---|
| `fra-timene.js` | FRA TIMENE FOR STUDENTENE (v7.49, brukerbestilling 2026-11-19) |
| `gjennomgang-modell.js` | GRUPPENE OG DET SOM ER GÅTT GJENNOM (v7.15), den rene delen |
| `gjennomgang.js` | GÅTT GJENNOM — oversikten for en gruppe av planer (v7.15) |
| `lagre-time.js` | LAGRE SOM TIME (v7.15) |
| `lerret.js` | LERRET PÅ ANNEN SKJERM (v6.50, brukerbestilling 2026-10-07) |
| `morf.js` | MORF — bytter bare det som er nytt i et element (v7.67) |
| `paminnelser.js` | PÅMINNELSER I VISNINGEN (v6.70, brukerbestilling 2026-10-11) |
| `plan-innsamling.js` | SAMLEØKT — to måter å bygge en kjøreplan mens man bruker appen (v5.27) |
| `plan-meny.js` | «LEGG TIL I KJØREPLAN»-MENYEN OG DEN AKTIVE KJØREPLANEN |
| `pres-artist.js` | ARTISTKORTETS LERRET (v5.40) — oppsettet i presentasjonsvisningen |
| `pres-notater.js` | PRIVATE NOTATER I VISNINGEN (v6.50, brukerbestilling 2026-10-07) |
| `pres-sjanger.js` | SJANGERKORTETS LERRET (v5.89) — oppsettet i presentasjonsvisningen |
| `presentasjon-modell.js` | PRESENTASJONSVISNING — ren modell (v5.24) |
| `presentasjon.js` | PRESENTASJONSVISNING — browser-delen (v5.24) |
| `private-stopp.js` | STOPP SOM BARE LÆREREN SER — slidene og quizene i en kjøreplan (v7.67) |
| `slide-kort.js` | SLIDEKORTET — åpner en slide i visningen (v7.06) |
| `slides-liste.js` | SLIDE-LISTA — det som er lest, uten Firebase (v7.06) |
| `slides-modell.js` | SLIDES — lærerens egne sider i visningen, utenfor pensum (v7.06) |
| `slides.js` | SLIDES — kjøring: abonnement og lagring (v7.06) |
| `stopp-etikett.js` | STOPP-ETIKETT — menneskelig navn på et kjøreplan-stopp (v5.75) |
| `visning.js` | VISNING — vinduet bak presentasjonsikonet (v5.41) |
| `visningskopi-modell.js` | SIKKERHETSKOPI AV VISNINGEN (v7.15), den rene delen |
| `visningskopi.js` | SIKKERHETSKOPI AV VISNINGEN (v7.15), kjøringen |

## `js/laerer/` Lærersiden

Skrivebordet, artistene, innholdsredigeringen, sjangertre-editoren, gjennomgangen av endringsforslag og import/eksport.

| Fil | Hva den gjør |
|---|---|
| `quiz-bestilling.js` | QUIZ — vinduet «Lag oppdrag» (v7.65) |
| `quiz-hjelp.js` | QUIZ — det vinduene på lærersiden deler (v7.65) |
| `quiz-import.js` | QUIZ — importen (v7.65) |
| `quiz-kort.js` | QUIZ — vinduet for én quiz: se, sjekke, rette og kontrollere (v7.65) |
| `sjanger-sentrale-velger.js` | «VELG SENTRALE» PÅ SJANGERKORTET (v7.28, brukerønske 2026-11-10) |
| `teacher-artists.js` | LÆRER — ARTISTER |
| `teacher-content.js` | LÆRER — INNHOLDSREDIGERING |
| `teacher-desk.js` | LÆRER — SKRIVEBORD (arbeidsflyt øverst på lærersiden) |
| `teacher-genres.js` | LÆRER — SJANGERTRE-EDITOR |
| `teacher-import.js` | LÆRER — IMPORT / EKSPORT / FLETTING |
| `teacher-quiz.js` | QUIZER — lista på lærersiden (v7.65) |
| `teacher-review.js` | LÆRER — ENDRINGSFORSLAG (review/diff) |
| `teacher-slides.js` | SLIDES PÅ SKRIVEBORDET — lag, rediger og slett (v7.06) |
| `teacher-state.js` | LÆRER — DELT KJERNE |

## `js/forslag/` Endringsforslag

Studentenes forslag til endringer på kortene, og hvilke felter som kan foreslås.

| Fil | Hva den gjør |
|---|---|
| `entity-values.js` | DELTE ENTITETSVERDIER — «hva står det nå?» for et endringsforslag |
| `proposal-fields.js` | FORESLÅBARE FELTER — hviteliste per entityType |
| `proposals.js` | ENDRINGSFORSLAG (studentside) |

## `js/utskrift/` Utskrift

Utvalget til heftet og heftets oppbygning. Selve siden er js/utskrift.js.

| Fil | Hva den gjør |
|---|---|
| `utskrift-modell.js` | UTSKRIFT — ren modell (v5.56) |
| `utskrift-utvalg.js` | UTSKRIFT — utvalget i nettleseren (v5.56) |

## `js/egne/` Mine lister

Studentenes egne lister over kort og lytteeksempler, og hva de har sett og hørt: modellene, lagringen i nettleseren, knappene på kortene og vinduet.

| Fil | Hva den gjør |
|---|---|
| `egne-kopi.js` | MINE LISTER — kopien som fil (v7.62, lå i egne-modell.js) |
| `egne-lager.js` | MINE LISTER — lagringen (v7.60) |
| `egne-lenke.js` | MINE LISTER — en liste som lenke (v7.61) |
| `egne-modell.js` | MINE LISTER — modellen (v7.60, brukerbestilling 2026-12-25) |
| `historikk-modell.js` | SETT OG HØRT — modellen (v7.62, trinn 3 i git ignore/egne-lister-plan.md) |
| `historikk.js` | SETT OG HØRT — registreringen, «Hørt»-knappen og haken (v7.62) |
| `liste-knapp.js` | MINE LISTER — «Legg til i liste» på kortene og radene (v7.60) |
| `mine-lister.js` | MINE LISTER — vinduene (v7.60) |
| `notat-modell.js` | NOTATER — modellen (v7.63, trinn 4 i git ignore/egne-lister-plan.md) |
| `notat.js` | NOTATER — ikonet og feltet på kortene og i spilleren (v7.63) |
| `notater-fane.js` | NOTATER — fanen i Mine lister (v7.63) |
| `oppslag.js` | MINE LISTER — oppslaget: navn og tilgjengelighet for én adresse |
| `oving-modell.js` | ØV PÅ LISTA — modellen (v7.64, trinn 5 i git ignore/egne-lister-plan.md) |
| `oving.js` | ØV PÅ LISTA — vinduet (v7.64) |
| `sett-og-hort.js` | SETT OG HØRT — fanen i Mine lister, og «Hva mangler jeg?» (v7.62) |
| `vindu.js` | MINE LISTER — byggeklossene vinduene deler (v7.62, lå i mine-lister.js) |

## `js/quiz/` Quizene

Filformatet og spørsmålene, oppdragene til KI-en, lista og lagringen. Vinduene på lærersiden ligger i js/laerer/.

| Fil | Hva den gjør |
|---|---|
| `apne-quizer.js` | ÅPNE QUIZER — lista over quizene studentene kan ta selv (v7.68) |
| `duell-modell.js` | DUELL — reglene: rommet, fasene og poengene (v7.69) |
| `duell.js` | DUELL — to mobiler mot hverandre på quiz.html (v7.69) |
| `mobil.js` | FELLES FOR MOBILSIDENE — quizen i timen og duellen (v7.69) |
| `qr.js` | QR-KODEN til en quiz eller en duell (v7.69) |
| `quiz-inngang.js` | QUIZ — inngangene for studentene (v7.68) |
| `quiz-lager.js` | QUIZ-LAGERET — lesing og lagring av quizene (v7.65) |
| `quiz-liste.js` | QUIZ-LISTA — oversikten som er lest, uten Firebase (v7.65) |
| `quiz-medier.js` | QUIZ — bildene, lyden og videoene i spørsmålene (v7.67) |
| `quiz-modell.js` | QUIZ — formatet, kontrollen og eksporten (v7.65) |
| `quiz-oppdrag.js` | QUIZ — oppdragene til KI-en (v7.65) |
| `quiz-spill.js` | QUIZ — Razzia i timen: lærerens vindu og det som vises på lerretet (v7.66) |
| `quiz-spiller.js` | QUIZ — mobilen: quiz.html (v7.66) |
| `razzia-poeng.js` | QUIZ — poengreglene fra Razzia (v7.66) |
| `solo-modell.js` | SOLO — rundene og rettingen (v7.68, etter Quiz Solo) |
| `solo-resultat.js` | SOLO — det som er lagret i nettleseren (v7.68) |
| `solo.js` | SOLO — vinduet der studenten tar en quiz alene (v7.68) |
| `spill-lager.js` | QUIZ — forbindelsen mellom lærerens vindu og mobilene (v7.66) |
| `spill-modell.js` | QUIZ — spillet i timen: fasene, det mobilene får se, og stillingen (v7.66) |
| `svarmerke.js` | QUIZ — merket foran hvert svar: farge, form og bokstav (v7.66) |

## `js/ui/` Byggeklosser for skjermen

Artistkortene og listene, modalene og meldingsboksene, tidslinjene, teknologikortene, oversikten på lærersiden, skjemadelene og YouTube-spilleren.

| Fil | Hva den gjør |
|---|---|
| `artist-skjema.js` | ARTISTSKJEMAET I FEM STEG — ett skjema overalt (v6.96) |
| `artist-strip.js` | ARTIST-STRIPE — artistens aktive periode som en liten tidslinje på kortet |
| `format-bar.js` | FORMATLINJE — knappene over tekstfeltene |
| `hodeknapper.js` | KNAPPER I KORTENES TITTELLINJE — den felles lytteren (v7.60) |
| `info-vindu.js` | OM APPEN — informasjonsikonet i toppmenyen (v7.33, vindu fra v7.34) |
| `kvittering.js` | KVITTERING — en kort linje nederst på skjermen (v7.60) |
| `row-editor.js` | RAD-EDITOR — gjenbrukbare add/collect for verk, musikkeksempler og kilder |
| `ui-dashboard.js` | UI — OVERSIKT (lærer) |
| `ui-edit.js` | UI — ENDRINGSFORSLAG (diff-hjelpere) |
| `ui-helpers.js` | UI — LAVNIVÅ-HJELPERE |
| `ui-metagruppe.js` | METAGRUPPENE I UTFORSK-LISTENE |
| `ui-modal-fragments.js` | DELTE MODAL-FRAGMENTER |
| `ui-modal.js` | UI — MODALER: åpne og lukke, tilbake-knappen og appens meldingsbokser |
| `ui-tech.js` | UI — TEKNOLOGI: innovasjonskortene (liste og detalj) |
| `ui-timeline.js` | UI — TIDSLINJER |
| `ui.js` | UI — rendering (artist- og listevisninger) |
| `viktighet.js` | VIKTIGHETSNIVÅET — ett aktivt nivå for hele appen, med merke i toppfeltet |
| `yt-spiller.js` | INNEBYGD YOUTUBE-SPILLER (flyttet ut av presentasjon.js i v5.28) |

## `js/data/` Data

Firestore (store.js er den eneste fila som snakker med databasen), den delte dataroten, appens tilstand, artistskjemaet og importformatet.

| Fil | Hva den gjør |
|---|---|
| `app-check.js` | APP CHECK — bevis på at forespørslene kommer fra historieappen.no (v7.22) |
| `app-state.js` | APPENS TILSTAND OG SIDENS VALG |
| `artist-cache.js` | ARTIST-CACHE — delt localStorage-lag for artistlista |
| `artist-normalize.js` | ARTIST-NORMALISERING — ren datalogikk, uten Firebase-avhengigheter |
| `artist-schema.js` | ARTIST-SKJEMA — én sannhetskilde for artistfeltene |
| `dok-objekter.js` | FRA FIRESTORE-DOKUMENTER TIL APPENS OBJEKTER (v7.46, samlepakken fase 0) |
| `emulator.js` | EMULATORBRYTEREN — appen mot Firebase-emulatoren i nettlesertestene (v7.13) |
| `gjest.js` | GJESTEVISNING (v7.56, brukerbestilling 2026-12-15) |
| `import-format.js` | IMPORT-FORMAT — ren parselogikk for JSON-filene |
| `kontakt-vakt.js` | KONTAKTVAKT: varsel når appen ikke når databasen (v7.53) |
| `pakke-kilde.js` | SAMLEPAKKEN TIL STUDENTENE: LESINGEN (v7.54, fase 2 i planen av 2026-11-17) |
| `shared-data.js` | DELT DATAROT — alle sider abonnerer på de delte samlingene herfra |
| `shared.js` | DELTE HJELPERE — brukes av alle sider |
| `sjekket-filter.js` | SJEKKET-FILTRENE — studentenes utgave av de delte samlingene (v6.89) |
| `store.js` | DATALAG — Firebase Firestore |
| `studentpakke-modell.js` | SAMLEPAKKEN TIL STUDENTENE: MODELLEN (v7.46, plan av 2026-11-17) |
| `studentpakke.js` | SAMLEPAKKEN TIL STUDENTENE: BYGGEREN (v7.46, fase 1 i planen av 2026-11-17) |

## `js/felles/` Felles hjelpere

Små hjelpere og vokabular som flere deler av appen bruker: tekst og lenker, kilder, søkeindeksen, tiår og instrumenter, dype lenker og bryterne.

| Fil | Hva den gjør |
|---|---|
| `feature-flags.js` | MIDLERTIDIGE BRYTERE — skjuler funksjoner i STUDENTVISNINGEN |
| `guide-deler.js` | «SLIK BRUKER DU APPEN» I DELER (v6.95, brukervalg 2026-10-13) |
| `kilde-retting.js` | RETTING AV KILDER FRA REFERANSER (v7.35) |
| `kilder.js` | KILDER — vokabular, publikasjoner og aggregering |
| `limits.js` | KONFIGURASJON, VOKABULAR OG TELLING |
| `linkify.js` | LENKER I LØPENDE TEKST — artist-, sjanger- og innovasjonsnavn blir klikkbare |
| `plateselskaper.js` | PLATESELSKAPENE — lista, skrivemåtene og koblingen til artistene |
| `podkast-rekkefolge.js` | PODKASTENES REKKEFØLGE (v6.48, brukerbestilling 2026-10-06) |
| `punkter.js` | OPPSUMMERINGSPUNKTER (v5.50) — 3–5 korte punkter per beskrivelse |
| `rich-text.js` | RIK TEKST — markdown-light for ALL løpende tekst i appen |
| `rolle.js` | ROLLEN — er dette studentvisningen? (v7.62, lå i js/visning/fra-timene.js) |
| `search.js` | SØK — én indeks over alt innholdet i appen |
| `side-faner.js` | LÆRERHÅNDBOKEN I FANER (v7.27, brukerønske 2026-11-09) |
| `sjekket.js` | BARE SJEKKET INNHOLD FOR STUDENTENE (v6.89, brukervalg 2026-10-13) |
| `story-format.js` | SJANGERHISTORIER OG INNHOLDSSIDER — oppslag |
| `timeline-lanes.js` | TIDSLINJE-BANER — ren logikk for artist-aktivitets-tidslinjen |
| `util.js` | SMÅ DELTE HJELPERE |
| `vis-lenke.js` | VIS-LENKER — dype lenker til alt søket kan åpne (v5.22) |

## `js/vendor/` Tredjepart

Kode skrevet av andre, brukt uendret.

| Fil | Hva den gjør |
|---|---|
| `qrcode.js` | QR Code Generator for JavaScript |
