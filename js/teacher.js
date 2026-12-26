// ============================================================================
//  LÆRERSIDEN (teacher.html) — innlogging, oppstart og abonnementer
// ----------------------------------------------------------------------------
//  Innlogging, oppstart og Firestore-abonnementer. All feature-logikk bor i
//  teacher-*.js-modulene; denne fila binder dem sammen rundt det delte
//  `state`/`ctx` fra teacher-state.js.
// ============================================================================

import {
  subscribeTeacherChecks,
  subscribeTimeforslag,
  subscribeNotater,
  subscribePendingEdits,
  mergeVarmekartRows,
  deleteTech,
  onAuthChange,
  signInWithGoogle,
  signOutTeacher,
} from "./data/store.js";
import { subscribeSharedData } from "./data/shared-data.js";
import { brukSjekker } from "./felles/sjekket.js";
import { onGenreModelChanged } from "./sjangre/genre-model.js";
import { TEACHER_EMAILS } from "./firebase-config.js";
import { CONFIGURED, $, showSetupBanner, wireFirestoreErrorBanner } from "./data/shared.js";
import { initExplore } from "./utforsk/explore.js";
import { lesVisFraUrl, provVisMaal } from "./utforsk/explore-apne.js";

import { state, ctx, renderAll, refreshControls, openAdminModal, setContentCheck, guardTeacherAction, setupModals } from "./laerer/teacher-state.js";
import { apneVelgSentrale } from "./laerer/sjanger-sentrale-velger.js";
import { openDetail, addMainGenreCheckToggle, openOversikt, openMangler, oppdaterOversiktPlateselskaper, setupFilters, openNyArtist } from "./laerer/teacher-artists.js";
import {
  openSingleDecadeModal,
  openSingleSubgenreModal,
  setupDecadeSingleSave,
  setupSubgenreSingleSave,
  setupEdgeSingleSave,
  openTechAdmin,
  setupTechAdmin,
  openPodkastAdmin,
  renderPodkastAdmin,
  setupPodkastAdmin,
  openStoryEditor,
  openPageEditor,
  setupStoryEditor,
  openTechEditor,
  refreshTechAdmin,
  nyttPlateselskap,
  migrerPlateselskaper,
} from "./laerer/teacher-content.js";
import { renderPendingEditsList, setupPendingEditsUi } from "./laerer/teacher-review.js";
import { initVisning, visningTikk } from "./visning/visning.js";
import { initMineLister } from "./egne/mine-lister.js";
import { initQuizInngang } from "./quiz/quiz-inngang.js";
import { initPlanMeny } from "./visning/plan-meny.js";
import { initPlanInnsamling, samleTikk } from "./visning/plan-innsamling.js";
import { initNotater, redigerNotatForKort } from "./visning/pres-notater.js";
import { startSlides } from "./visning/slides.js";
import { openSlides } from "./laerer/teacher-slides.js";
import { openQuizer, quizKnapp } from "./laerer/teacher-quiz.js";
import { startQuizer } from "./quiz/quiz-lager.js";
import { onQuizerEndret, quizPagar } from "./quiz/quiz-liste.js";
import { refreshSjangerInfo } from "./sjangre/genealogy.js";
import { initYtSpiller } from "./ui/yt-spiller.js";
import { initUtskriftValg } from "./utskrift/utskrift-utvalg.js";
import { settLaererside, initViktighetsMerke } from "./ui/viktighet.js";
import { renderDesk } from "./laerer/teacher-desk.js";
import { setupDataButtons, setupImportChoice } from "./laerer/teacher-import.js";
import { setupFormatBars } from "./ui/format-bar.js";
import { GENRE_ADMIN_HTML, openGenreAdmin, setupGenreAdmin, refreshGenreAdmin } from "./laerer/teacher-genres.js";
import { melding, bekreft } from "./ui/ui-modal.js";
import { erGjestemodus, avsluttGjest, skjulStudentdata } from "./data/gjest.js";

// ----------------------------------------------------------------------------
//  Innlogging
// ----------------------------------------------------------------------------

let signedInNotTeacher = false;

// Gjestevisningen (v7.56, brukerbestilling 2026-12-15): med gjestekoden
// (js/gate.js) og uten lærerinnlogging vises lærervisningen uten innlogging.
// Datalaget stopper all skriving (js/data/store.js), og de private lytterne
// (Navn fra timene, notatene) startes ikke: reglene ville avvist dem.
// Gjesten startes først når innloggingen er avklart, så en lærer som alt er
// innlogget i nettleseren, aldri blir gjest.
let gjestOkt = false;
let authAvklart = false;
let laererInne = false;

// Velkomstvinduet vises én gang per fane (sessionStorage), ikke ved hver
// lasting: gjesten skal se det helt i starten og kunne klikke det vekk.
const GJEST_VELKOMMEN = "pensum-gjest-velkommen";

function provGjest() {
  if (!authAvklart || laererInne || state.started || !erGjestemodus()) return;
  gjestOkt = true;
  document.body.classList.add("is-teacher", "er-gjest");
  const konto = document.getElementById("innst-konto");
  if (konto) konto.textContent = "Gjestevisning: ingen innlogging, og ingenting lagres.";
  const avslutt = document.getElementById("gjest-avslutt");
  if (avslutt) avslutt.hidden = false;
  startApp();
  let sett = false;
  try { sett = sessionStorage.getItem(GJEST_VELKOMMEN) === "1"; } catch { /* lagring sperret: vis vinduet */ }
  if (!sett) {
    try { sessionStorage.setItem(GJEST_VELKOMMEN, "1"); } catch { /* vises igjen neste gang, det er greit */ }
    melding("Du ser lærervisningen og kan åpne alt, men ingenting du gjør blir lagret.", { tittel: "Gjestevisning" });
  }
}

function setupGate() {
  const msg = $("#gate-msg");
  const signinBtn = $("#google-signin");

  signinBtn.addEventListener("click", () => {
    if (signedInNotTeacher) { signOutTeacher(); return; }
    signInWithGoogle().catch((e) => {
      if (e.code !== "auth/popup-closed-by-user")
        msg.textContent = "Innlogging mislyktes: " + e.message;
    });
  });

  // Siden lastes på nytt etter utloggingen (v7.11, audit v5.93 funn 19). De
  // lærerlesbare lytterne (Navn fra timene, notatene, slidene) fikk ellers
  // permission-denied, og banneret sa feilaktig at reglene måtte publiseres.
  // En ny innlogging i samme fane startet heller ikke lytterne på nytt.
  $("#logout").addEventListener("click", async () => {
    try { await signOutTeacher(); } finally { location.reload(); }
  });
  // Avslutt gjestevisningen (Innstillinger): nettleseren glemmer gjestekoden.
  $("#gjest-avslutt")?.addEventListener("click", () => { avsluttGjest(); location.reload(); });

  onAuthChange((user) => {
    authAvklart = true;
    if (user && TEACHER_EMAILS.includes(user.email)) {
      laererInne = true;
      // Logger læreren inn mens en gjesteøkt står, startes siden på nytt som
      // lærer: lytterne og kilden ble valgt for gjesten.
      if (gjestOkt) { location.reload(); return; }
      signedInNotTeacher = false;
      msg.textContent = "";
      document.body.classList.add("is-teacher");
      // Innstillingene viser hvilken konto som er logget inn (v6.44).
      const konto = document.getElementById("innst-konto");
      if (konto) konto.textContent = `Logget inn som ${user.email}`;
      // Stemme-identiteten er uid-en (getClientId er null før innlogging har
      // landet). Uten dette ville lærerens EGNE «Merk ★» stått som umerkede.
      if (state.clientId !== user.uid) {
        state.clientId = user.uid;
        if (state.started) renderAll();
      }
      if (!state.started) startApp();
    } else if (user && !user.isAnonymous) {
      signedInNotTeacher = true;
      if (!gjestOkt) document.body.classList.remove("is-teacher");
      msg.textContent = `Kontoen ${user.email} har ikke lærertilgang.`;
      signinBtn.textContent = "Logg ut og prøv en annen konto";
      provGjest();
    } else {
      // Ingen bruker ELLER kun den automatiske anonyme økten (stemme-
      // identitet) — begge betyr «ikke logget inn» for lærer-gaten.
      signedInNotTeacher = false;
      if (!gjestOkt) document.body.classList.remove("is-teacher");
      msg.textContent = "";
      signinBtn.textContent = "Logg inn med Google";
      provGjest();
    }
  });
  // Gjestekoden kan også skrives inn i sperren etter at siden er lastet.
  Promise.resolve(window.__pensumGate?.klar).then(provGjest);
}

// ----------------------------------------------------------------------------
//  Oppstart
// ----------------------------------------------------------------------------

function startApp() {
  state.started = true;
  // Hele oppsettet i try/catch: startApp kjører først ETTER Google-innlogging,
  // og et ukjent kast her har før drept hele lærersiden STILLE (v4.60) —
  // started sto som true, auth-callbacken prøvde aldri igjen, og siden så
  // normal ut med døde knapper. Nå vises feilen i banneret i stedet.
  try {
    startAppInner();
  } catch (err) {
    console.error("Lærersiden feilet under oppstart:", err);
    const banner = $("#banner");
    if (banner) {
      banner.textContent = `Lærersiden fikk en feil under oppstart (${err?.message || err}). Last siden på nytt. Hjelper ikke det, sjekk konsollen.`;
      banner.className = "banner banner-error";
      banner.style.display = "block";
    }
  }
}

function startAppInner() {
  // Viktighetsnivået (v6.85): læreren ser alltid graden, og merket står i toppfeltet.
  settLaererside(true);
  initViktighetsMerke();
  setupFilters();
  // Sjangertre-editorens modaler injiseres FØR setupModals, som kobler lukking
  // på alle .modal-backdrop den finner.
  const genWrap = document.createElement("div");
  genWrap.innerHTML = GENRE_ADMIN_HTML;
  while (genWrap.firstElementChild) document.body.appendChild(genWrap.firstElementChild);

  setupModals();
  setupGenreAdmin();
  // Innhold-området (v6.10, U5): de samme åpnerne som før, samlet ett sted.
  document.getElementById("btn-t-inn-sjangertre")?.addEventListener("click", openGenreAdmin);
  document.getElementById("btn-t-inn-oversikt")?.addEventListener("click", openOversikt);
  document.getElementById("btn-t-inn-mangler")?.addEventListener("click", openMangler);
  // Slides (v7.06) har overtatt flisen til Innovasjonskort (de finnes andre steder, se onTechAdmin under).
  document.getElementById("btn-t-inn-slides")?.addEventListener("click", () => openSlides());
  document.getElementById("btn-t-inn-quizer")?.addEventListener("click", () => openQuizer());
  document.getElementById("btn-t-inn-podkast")?.addEventListener("click", () => openPodkastAdmin());
  // Visning-vinduet bak presentasjonsikonet (v5.41): kjøreplanene og
  // editoren bor der nå, ikke i Oversikt.
  initVisning();
  setupDataButtons();
  setupImportChoice();
  setupDecadeSingleSave();
  setupPendingEditsUi();
  setupSubgenreSingleSave();
  setupEdgeSingleSave();
  setupStoryEditor();
  // Formatlinja over alle tekstfelter merket med data-format (beskrivelser,
  // tiårstekster, koblingstekster). Historie-editoren har sin egen i HTML-en.
  setupFormatBars();

  ctx.explore = initExplore({
    getState: () => state,
    onArtistClick: openDetail,
    onSlektstre: () => { window.location.href = "tre.html"; },
    onSubgenreEdit: (label, level) => openSingleSubgenreModal(label, level),
    // Private notater (v6.58): sjanger-popupens «Notater»-knapp (#sj-extra,
    // genealogy.js → explore-context.js' sjangerOpts) kaller denne — se
    // js/visning/pres-notater.js. Student-sidene setter aldri onNotat, så
    // knappen vises bare her.
    onNotat: (hva, id, navn) => redigerNotatForKort(hva, id, navn),
    // «Velg sentrale» på sjangerkortet (v7.28): bare læreren velger.
    onVelgSentrale: (label, navn) => apneVelgSentrale(label, navn),
    // «2 quizer» på sjangerkortet (v7.65). Åpner lista ved sjangeren.
    quizKnapp,
    onQuizer: (id) => openQuizer(id),
    onStoryEdit: (genre) => openStoryEditor(genre),
    onPageEdit: (pageId) => openPageEditor(pageId),
    // «Nytt plateselskap» i oversikten (v7.12): læreren styrer lista selv.
    onNyttPlateselskap: () => nyttPlateselskap(),
    // Frittstående referanser har ikke noe kort å åpne fra Referanser-lista;
    // læreren får redigeringslista i stedet, med den valgte raden uthevet.
    // Varmekart-redigering: celleklikk sender hele den nye raden hit. Vi FLETTER
    // den ene raden inn i det som ligger i Firestore (mergeVarmekartRows leser
    // fersk fra serveren først), så et klikk aldri kan slette de andre sjangrene
    // — heller ikke før content-snapshotet har landet, eller fra to faner
    // samtidig. Guarden hindrer dessuten redigering mot en tom/villedende
    // celleverdi før innholdet er lastet.
    onHeatEdit: (genre, values) => {
      if (!state.contentLoaded) {
        melding("Varmekartet er ikke ferdig innlastet ennå. Vent et øyeblikk og prøv igjen.");
        return Promise.resolve();
      }
      return mergeVarmekartRows({ [genre]: values });
    },
    onMainGenreCheck: (genre) => addMainGenreCheckToggle(genre),
    getCheckedState: () => state.teacherChecks,
    onTechAdmin: () => openTechAdmin(),
    // Tiårsvinduets fanene (v6.07): Rediger åpner lærerens tiårsmodal på
    // samme tiår og samme tekst (samfunn eller teknologi).
    onDecadeEdit: (decade, mode) => openSingleDecadeModal(decade, mode),
    // Sjekk-knapp i detaljvisningene (sjanger, historie, røtter, innovasjonskort).
    onCheck: (category, id, on) => setContentCheck(category, id, on),
    onTechEdit: (t, preset) => openTechEditor(t, preset),
    // «Legg til artist» i Instrumenter (v6.96): lærerens eget artistskjema.
    onNyArtist: () => openNyArtist(),
    // Podkast-administrasjonen nås nå fra Podkaster-fanen under Instrumenter
    // (dashbordkortet er borte), så lærer fortsatt kan laste opp episoder.
    onPodkastAdmin: () => openPodkastAdmin(),
    // Returnerer et løfte (v6.25): bekreftelsen er appens egen dialog, ikke
    // nettleserens confirm, så svaret kommer etterpå. explore-tech venter.
    onTechDelete: async (id) => {
      if (!(await bekreft("Kortet slettes for godt.", { tittel: "Slette dette innovasjonskortet?", ja: "Slett", farlig: true }))) return false;
      guardTeacherAction(deleteTech(id));
      return true;
    },
  });

  // Lenkeknappenes «Legg til i kjøreplan»-meny virker også her, lærersiden
  // har de samme kortene, og innloggingen er garantert. ETTER initExplore, som
  // på forsiden og slektstresiden (v5.52): en samleøkt som står på når sida
  // lastes, leser planene med én gang, og før initExplore fantes ikke state.
  // Lytteeksemplene spilles i appen, alltid (v5.77): én lytter for hele siden.
  initYtSpiller();
  initPlanMeny();
  initPlanInnsamling();
  // Private notater (v6.58): lærersiden presenterer aldri noe eget lerret,
  // så «aktivt kort» kommer alltid fra knappene (redigerNotatForKort), ikke
  // fra et åpent presentasjonskort. Bare innloggede lærere (TEACHER_EMAILS
  // over) og gjester (v7.56) kommer forbi gaten foran siden, og gjesten får
  // ikke lese de private notatene.
  initNotater({ erLaererNaa: () => !gjestOkt });
  // «Ta med i utskriften» i kortenes tittellinje + merket på skriverikonet (v5.56).
  initUtskriftValg({ hentData: () => state });
  // Mine lister: bokmerket på kortene og i toppmenyen (v7.60), også via ?lister=1.
  initMineLister();
  // Quiz-ikonet i toppmenyen (v7.68), også via ?quiz=1.
  initQuizInngang();

  // Tiår-kortet (v6.07, S1) åpner det samme tiårsvinduet som studentene ser;
  // «Rediger» i fanene fører til lærerens tiårsmodal (onDecadeEdit over).
  // Lytt (U7) åpner spillelistene.
  $("#btn-t-tiar")?.addEventListener("click", () => ctx.explore.openDecadeList());
  $("#btn-t-lytt")?.addEventListener("click", () => ctx.explore.openLytt());
  // Tidslinje-inngang fra artistlistas filterrad (samme delte modal som fra
  // Sjangre-modalen — én implementasjon i explore-tidslinje.js).
  const btnTid = document.getElementById("btn-tidslinje-artister");
  if (btnTid) btnTid.addEventListener("click", () => ctx.explore.openTidslinje());
  $("#btn-t-genres")?.addEventListener("click", ctx.explore.openSubgenreList);
  const btnStoreBildet = document.getElementById("btn-t-store-bildet");
  if (btnStoreBildet) btnStoreBildet.addEventListener("click", ctx.explore.openStoreBildet);
  const btnTInstr = document.getElementById("btn-t-instrumenter");
  if (btnTInstr) btnTInstr.addEventListener("click", ctx.explore.openInstrumenter);
  setupPodkastAdmin();
  const btnArtister = document.getElementById("btn-t-artister");
  if (btnArtister) btnArtister.addEventListener("click", () => {
    // Overskriften «Artistkort» øverst, under det faste toppfeltet (v6.67;
    // var selve lista, som la overskrift og filtre skjult under toppfeltet).
    document.getElementById("artistkort-tittel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => $("#f-search")?.focus({ preventScroll: true }), 300);
  });
  setupTechAdmin();

  // «Ny artist» (v6.96): det felles femstegs-skjemaet i et vindu her, lagret
  // direkte som aktiv. Før gikk knappen til studentskjemaet og godkjenningskøen.
  document.getElementById("btn-ny-artist")?.addEventListener("click", () => openNyArtist());

  // Skrivebordet (arbeidsflyt-innboksen øverst) tegnes på nytt ved hvert
  // snapshot som påvirker tallene: forslag inn/ut, kort sjekket, innhold skrevet.
  const refreshDesk = () => renderDesk($("#desk-body"));

  if (!CONFIGURED) {
    refreshControls();
    renderAll();
    refreshDesk();
    showSetupBanner();
    return;
  }

  // Vis banner hvis en sanntidslesing avvises (f.eks. stale publiserte regler) —
  // lærersiden hadde #banner-elementet men koblet det aldri før.
  wireFirestoreErrorBanner();

  refreshControls();
  // Én rute inn for de syv delte samlingene (js/data/shared-data.js), samme som
  // forsiden og slektstresidene. keepPendingTech: lærersiden er stedet
  // innovasjonskort GODKJENNES, så den må se dem som venter — den eneste
  // tillatte forskjellen mellom sidene.
  // Vokabularet lander med content-snapshotet, etter at filtrene er fylt.
  onGenreModelChanged(() => { refreshControls(); refreshDesk(); });

  subscribeSharedData(state, {
    keepPendingTech: true,
    gjest: gjestOkt,
    // Læreren ser alltid det usjekkede (v6.89, js/felles/sjekket.js).
    laererside: true,
    onArtists: () => {
      refreshControls();
      renderAll();
      refreshDesk();
      // «Alle artister (n)» i Instrumenter-kortet telles av artistene.
      ctx.explore?.renderInstrumenter?.();
      // Plateselskapskortet viser artistene med selskapet (v6.37).
      ctx.explore?.renderPlateselskaper?.();
      oppdaterOversiktPlateselskaper();
      // Et åpent tiårsvindu (Musikk-fanen bygges av artistene).
      ctx.explore?.refreshDecadeView?.();
      // Et åpent sjangerkort (de sentrale lytteeksemplene, v7.28).
      ctx.explore?.artistsChanged?.();
      // En åpen kjøreplan-kladd med «laster …»-stopp (audit v5.42 funn 8).
      visningTikk();
      provVisMaal();
    },
    // genreDescsChanged: et åpent sjangerkort viser fersk beskrivelse med én
    // gang (beskrivelsene bor i egen samling — content-snapshotet dekker dem ikke).
    onGenreDescs: () => { refreshDesk(); ctx.explore?.genreDescsChanged?.(); visningTikk(); provVisMaal(); },
    onContent: () => {
      // Åpne innholdsvisninger (sider/varmekart/instrumentsammendrag)
      // re-rendres så import/redigering slår gjennom umiddelbart.
      ctx.explore?.contentChanged?.();
      // Overgangen (v7.12): de 13 første plateselskapene får navn og skrivemåter
      // skrevet inn i dokumentene sine. Én gang per sidevisning.
      if (!gjestOkt) migrerPlateselskaper();
      ctx.explore?.renderInstrumenter?.();
      oppdaterOversiktPlateselskaper();
      refreshGenreAdmin();
      refreshDesk();
      // Kjøreplan-lista i Visning-vinduet følger snapshotet (aldri midt i en
      // redigering).
      visningTikk();
      samleTikk();
      provVisMaal();
    },
    onPodcasts: () => { renderPodkastAdmin(); ctx.explore?.renderInstrumenter?.(); },
    // Tiårstekstene (v6.23, Fable F2): «Rediger» i tiårsfanene lagrer oppå
    // tiårsvinduet, som skal vise den nye teksten når læreren går tilbake.
    onDecades: () => { ctx.explore?.refreshDecadeView?.(); provVisMaal(); },
    // ?vis=-lenker til en sjangerkobling venter på koblingstekstene.
    onEdgeDescs: () => provVisMaal(),
    // Åpne teknologi-visninger (admin-lista, innovasjonskortet og en åpen
    // Instrumenter-fane) tegnes på nytt, så lagring slår gjennom umiddelbart.
    onTech: () => {
      renderPendingEditsList();
      refreshTechAdmin();
      ctx.explore?.refreshTechDetail?.();
      ctx.explore?.refreshTeknologi?.();
      ctx.explore?.renderInstrumenter?.();
      ctx.explore?.refreshDecadeView?.();
      refreshDesk();
      visningTikk();
      provVisMaal();
    },
  });
  subscribeTeacherChecks((checks) => {
    state.teacherChecks = checks; state.teacherChecksLoaded = true; refreshDesk();
    // Referanser velger radene etter sjekkene (v7.37). sjekket.js får dem her,
    // siden datalaget ikke abonnerer på lærersiden; regelen er av for læreren.
    // brukSjekker sender «pensum:sjekker», og Referanser tegnes på nytt.
    brukSjekker(checks);
    // Avhukingen på plateselskapskortene teller i Oversikten (v6.37).
    oppdaterOversiktPlateselskaper();
  });
  // Navn fra timen (v5.82): bare læreren kan lese samlingen, og lærersiden
  // starter først etter innlogging, så abonnementet får aldri avslag. En gjest
  // (v7.56) får tomme lister: reglene ville avvist lesingen, og fornavnene er
  // personopplysninger.
  if (gjestOkt) {
    state.timeforslag = [];
    state.timeforslagLoaded = true;
  } else {
    subscribeTimeforslag((liste) => { state.timeforslag = liste; state.timeforslagLoaded = true; refreshDesk(); });
    // Private notater (v6.50): med i sikkerhetskopien. Er reglene ikke
    // publisert ennå, blir lista bare tom; resten av lærersiden går som før.
    subscribeNotater((n) => { state.notater = n || {}; }, () => {});
  }
  // Slidene (v7.06) ligger i de samme notatene (nøkkel slide:<id>). De leses av slides.js
  // med eget abonnement, så notat-linja over beholder sin form (testet i kildekoden).
  startSlides();
  // Oversikten over quizene (v7.65): ett dokument, og bare når læreren er innlogget.
  startQuizer();
  // Et sjangerkort som sto åpent før oversikten var lest, får knappen nå.
  onQuizerEndret(() => refreshSjangerInfo());
  // Ble siden lastet på nytt midt i en quiz, fortsetter den (v7.66).
  if (quizPagar()) void import("./quiz/quiz-spill.js").then((m) => m.gjenopptaSpill());
  subscribePendingEdits((edits) => {
    state.pendingEdits = gjestOkt ? edits.map(skjulStudentdata) : edits;
    renderPendingEditsList(); refreshDesk();
  });

  // Tegn Skrivebordet med en gang (tomt/nullstilt) så panelet ikke står blankt
  // før første snapshot lander.
  refreshDesk();

  // ?vis= (v6.23, Fable F11): lærersiden skriver kortets adresse ved hver
  // åpning (ui-modal.js), og en oppdatering skal åpne kortet igjen, som på
  // forsiden. Ruteren venter på dataene (provVisMaal i hookene over).
  lesVisFraUrl();

  // (Oppstarts-vedlikeholdet er borte: de ni engangsmigreringene ble fjernet i
  // v4.19, og felt-oppryddingen i genreDescriptions i v4.23 — se store.js.)

  // Tannhjulikonet på de andre sidene lenker hit med #innstillinger: åpne
  // innstillingene når læreren er innlogget. Hashen ryddes bort, så en refresh
  // ikke gjenåpner modalen. (Oversikt-ikonet i toppfeltet er fjernet i v6.72,
  // brukerønske 2026-10-11: Oversikt er en knapp i Innhold. Et gammelt
  // bokmerke med #oversikt åpner den fortsatt.)
  const hash = location.hash;
  if (hash === "#innstillinger" || hash === "#oversikt") {
    history.replaceState(null, "", location.pathname);
    if (hash === "#innstillinger") openAdminModal("modal-settings");
    else openOversikt();
  }
}

setupGate();
