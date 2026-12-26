// ============================================================================
//  DATALAG — Firebase Firestore
// ----------------------------------------------------------------------------
//  All kommunikasjon med databasen skjer her. Bruker Firestore i sanntid,
//  slik at alle i klassen ser endringer umiddelbart.
// ============================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  initializeFirestore,
  connectFirestoreEmulator,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  // Skrivefunksjonene får et fs-prefiks: modulen bruker bare de sperrede
  // utgavene under (gjestevisningen, v7.56).
  addDoc as fsAddDoc,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  deleteDoc as fsDeleteDoc,
  deleteField,
  getDoc,
  getDocs,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  Timestamp,
  writeBatch as fsWriteBatch,
  query,
  where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
  connectAuthEmulator,
  signInWithCredential,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js";

import { firebaseConfig, TEACHER_EMAILS } from "../firebase-config.js";
import { erGjestemodus, GjestFeil, meldBlokkert } from "./gjest.js";
import { emulatorModus, EMULATOR_KONFIG, EMULATOR_FIRESTORE, EMULATOR_AUTH } from "./emulator.js";
import { appCheckModus, APP_CHECK_NOKKEL } from "./app-check.js";
import { isMainGenre, GENEALOGY_MAIN_GENRES, GENEALOGY_META_GENRES, findTreeGenreNode } from "../sjangre/genre-model.js";
import { normalizeArtist, buildArtistDoc, resubmitArtistFields } from "./artist-normalize.js";
import { RETUR_FELTER } from "./artist-schema.js";
import { genererReturKode, normaliserReturKode, merkHarSendtInn } from "../felles/util.js";
import { PROPOSABLE_KEYS } from "../forslag/proposal-fields.js";
import {
  dokListe, artisterFraDok, tiarFraDok, sjangerbeskrivelserFraDok, koblingerFraDok,
  podkasterFraDok, innovasjonerFraDok, innholdFraDok, sjekkerFraDok,
} from "./dok-objekter.js";
import { mergeHeatRows } from "./import-format.js";
import { BATCH_MAX, DECADES, INSTRUMENT_TIMELINE_GROUPS, instrumentPageId } from "../felles/limits.js";

// Normaliserings-/bygge-logikken bor i artist-normalize.js (ren modul,
// enhetstestbar) og importeres direkte der den trengs — store.js bruker den
// internt (subscribeArtists/buildArtistDoc).

// Nettlesertestene (v7.13, js/data/emulator.js): på localhost med ?emulator=1
// kjører appen mot Firebase-emulatoren under demo-pensum, med minne-cache, og
// aldri mot det ekte prosjektet.
const EMULATOR = emulatorModus();
const app = initializeApp(EMULATOR ? EMULATOR_KONFIG : firebaseConfig);

// App Check (v7.22, js/data/app-check.js) MÅ startes før Firestore og Auth,
// ellers går de første forespørslene ut uten bevis. Feiler den, kjører appen
// videre uten: så lenge håndhevingen er av, merkes forespørslene bare ukjente.
// På localhost brukes feilsøkingsbeviset (se app-check.js), og flagget MÅ
// settes før initializeAppCheck.
const APP_CHECK = EMULATOR ? null : appCheckModus();
if (APP_CHECK) {
  try {
    if (APP_CHECK === "feilsoking") self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(APP_CHECK_NOKKEL),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (e) {
    console.warn("App Check kunne ikke startes:", e?.message || e);
  }
}

// Persistent lokal cache: Firestore lagrer dokumentene i IndexedDB og gjenopptar
// lyttere med resume-token, slik at kun ENDREDE dokumenter faktureres ved
// gjenbesøk/reload i stedet for hele kolleksjonen på nytt (kutter storparten av
// lesene og holder oss trygt innenfor gratiskvoten for et helt kull).
// persistentMultipleTabManager håndterer flere åpne faner. Faller tilbake til
// minne-cache i nettlesere uten IndexedDB (f.eks. eldre Safari privat modus),
// så appen alltid initialiserer.
let db;
if (EMULATOR) {
  db = getFirestore(app);
  connectFirestoreEmulator(db, EMULATOR_FIRESTORE.host, EMULATOR_FIRESTORE.port);
} else {
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch (e) {
    console.warn("Persistent Firestore-cache utilgjengelig – bruker minne-cache:", e?.message || e);
    db = getFirestore(app);
  }
}

const auth = getAuth(app);
if (EMULATOR) {
  connectAuthEmulator(auth, EMULATOR_AUTH, { disableWarnings: true });
  // Testinnloggingen finnes bare i emulatoren: et Google-bevis uten signatur,
  // som bare emulatoren godtar. Testene logger inn som lærer med den.
  if (typeof window !== "undefined") {
    window.__pensumTest = {
      loggInn: (email, sub = "laerer-test") =>
        signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true }))),
    };
  }
}
const googleProvider = new GoogleAuthProvider();

const artistsCol = collection(db, "artists");
const decadesCol = collection(db, "decades");
// Sjangerbeskrivelser (alle nivåer: meta/main/sub). Het tidligere «subgenres»
// — navnet kolliderte med artistfeltet `subGenre`; migrert 2026-07.
const genreDescsCol = collection(db, "genreDescriptions");
// Koblingsbeskrivelser (strekene i slektstreet). Doc-ID = edgeKey(fra, til),
// f.eks. "blues__jazz" — se GENEALOGY_EDGES/edgeKey i genealogy.js.
const edgeDescsCol = collection(db, "edgeDescriptions");
const podcastsCol = collection(db, "podcasts");
// Lærerens private notater til kortene (v6.50): egen samling, fordi
// artistene og content kan leses av alle. Bare læreren leser og skriver.
const notaterCol = collection(db, "notater");
// Quizene (v7.65): egen samling, for content kan leses av alle, og da kunne
// fasiten slås opp. Oversikten (quizer/oversikt) er det eneste som lyttes på.
const quizerCol = collection(db, "quizer");
// Navn fra timen (v5.82): lærerens hurtignotater fra visningen. Bare læreren
// har lesetilgang (firestore.rules), så abonnementet settes opp kun på
// lærersiden, etter innlogging.
const timeforslagCol = collection(db, "timeforslag");
const techCol = collection(db, "tech");
const pendingEditsCol = collection(db, "pendingEdits");
// Innholdssider (Om historie, Røtter) og varmekartet — se INNHOLD-seksjonen.
const contentCol = collection(db, "content");

// ----------------------------------------------------------------------------
//  STEMME-IDENTITET (anonym innlogging)
//  Hver nettleser logges inn anonymt hos Firebase — usynlig for studenten,
//  ingen e-post/passord. uid-en brukes som stemme-identitet, og Firestore-
//  reglene håndhever at kun EGEN uid kan legges til/fjernes i votedUpBy.
//  Overgang: hvis anonym innlogging ikke er aktivert i Firebase Console ennå,
//  faller vi tilbake til den gamle localStorage-ID-en (fungerer kun så lenge
//  de gamle, slakke reglene er publisert).
// ----------------------------------------------------------------------------

const AUTH_CONFIGURED = !String(firebaseConfig.apiKey).startsWith("DIN_");

// Én delt «innlogging pågår»-promise: oppstartens onAuthStateChanged og
// ensureAuth (fra voteUp/addArtist osv.) må ALDRI starte to parallelle
// signInAnonymously. Uten dedupen kan et stemmeklikk i vinduet før første
// innlogging er ferdig lage en NY anonym bruker → foreldreløs stemme-identitet
// (uid-en stemmen skrives med ≠ den som persisteres), som gir «har stemt» som
// aldri vises, umulig angre, og en reell dobbeltstemme. Nullstilles når kallet
// er ferdig, så en senere utlogging kan logge inn på nytt.
let signInInFlight = null;
function signInAnonymouslyOnce() {
  if (!signInInFlight) {
    // authStateReady() venter på at Firebase har gjenopprettet en lagret
    // innlogging fra IndexedDB. Uten den ventingen er auth.currentUser null de
    // første øyeblikkene etter hver sidelast — OGSÅ for en innlogget lærer — og
    // da bytter signInAnonymously() ut Google-økta med en fersk anonym bruker:
    // SDK-en gjenbruker bare ANONYME økter («if (currentUser?.isAnonymous)
    // return …», ellers signUp + _updateCurrentUser). Læreren ble altså logget
    // ut av å være innom forsiden (v5.13, der fetchMineReturer ble det første
    // kallet som traff dette vinduet ved sidelast i stedet for ved et klikk).
    // currentUser-sjekken ETTER ventingen er den absolutte sperren: en ekte
    // innlogging skal aldri erstattes av en anonym økt.
    // NB: authStateReady kom i SDK 10.3 — sjekk at den finnes hvis versjonen
    // i importen øverst endres.
    signInInFlight = auth.authStateReady()
      .then(() => auth.currentUser || signInAnonymously(auth).then((cred) => cred.user))
      .finally(() => { signInInFlight = null; });
  }
  return signInInFlight;
}

// Hold nettleseren innlogget: logg inn anonymt ved oppstart og på nytt etter
// utlogging (en lærer som logger ut, får ny anonym økt automatisk).
if (AUTH_CONFIGURED) {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      signInAnonymouslyOnce().catch((e) =>
        console.warn("Anonym innlogging utilgjengelig (aktiver «Anonymous» i Firebase Console → Authentication → Sign-in method):", e.code)
      );
    }
  });
}

// Venter på en innlogget bruker (anonym eller Google). Kaster hvis anonym
// innlogging ikke er aktivert — da feiler stemmingen synlig (voteFailed), i
// stedet for å skrive en identitet reglene uansett avviser.
async function ensureAuth() {
  // Rask vei når økta alt er avklart. En currentUser som FINNES er alltid den
  // riktige; det er fraværet som ikke kan tolkes før authStateReady (se over).
  if (auth.currentUser) return auth.currentUser;
  return signInAnonymouslyOnce();
}

// Klient-ID for rendering (hvilke kort har JEG stemt på) = uid-en stemmene
// faktisk registreres med. Null før anonym innlogging har landet; sidene
// oppdaterer seg selv via onAuthChange. Den gamle localStorage-ID-en er fjernet
// (v4.23): den stammet fra tiden før anonym auth, og etter at reglene begynte å
// kreve egen uid var den ikke bare død — en stemme skrevet med den ble ALLTID
// avvist. Verifisert mot live-Firestore: 0 av 319 artister har slike stemmer.
export function getClientId() {
  return (AUTH_CONFIGURED ? auth.currentUser?.uid : null) || null;
}

// ----------------------------------------------------------------------------
//  SKRIVESPERRE I GJESTEVISNINGEN (v7.56, brukerbestilling 2026-12-15)
// ----------------------------------------------------------------------------
//  All skriving i appen går gjennom de fem funksjonene under (addDoc, setDoc,
//  updateDoc, deleteDoc og writeBatch().commit). I gjestemodus (gjestekoden i
//  js/gate.js) avvises de før noe sendes, gjesten får en kort beskjed øverst
//  (js/data/gjest.js), og kallet feiler med GjestFeil. Er læreren innlogget
//  med Google i samme nettleser, gjelder ikke sperren: da er det læreren som
//  skriver. Databasereglene avviser uansett skriving fra andre enn læreren;
//  sperren her gjør at ingenting prøves. Ingen annen modul importerer
//  skrivefunksjonene fra Firestore (vakttest i tests/unit/gjest.test.js).
function laererInnlogget() {
  const u = AUTH_CONFIGURED ? auth.currentUser : null;
  return !!u && !u.isAnonymous && TEACHER_EMAILS.includes(u.email);
}
function skrivesperre() {
  return erGjestemodus() && !laererInnlogget();
}
function sperret(skriv) {
  return (...args) => {
    if (skrivesperre()) {
      meldBlokkert();
      return Promise.reject(new GjestFeil());
    }
    return skriv(...args);
  };
}
const addDoc = sperret(fsAddDoc);
const setDoc = sperret(fsSetDoc);
const updateDoc = sperret(fsUpdateDoc);
const deleteDoc = sperret(fsDeleteDoc);
function writeBatch(database) {
  const batch = fsWriteBatch(database);
  batch.commit = sperret(batch.commit.bind(batch));
  return batch;
}

// ----------------------------------------------------------------------------
//  SANNTIDS-LYTTERE
// ----------------------------------------------------------------------------

// Delt feilhandler for sanntidslyttere: logg + varsle UI-et (banneret som
// wireFirestoreErrorBanner viser). Brukt av ALLE subscribe-funksjoner, så en
// avvist lesing (f.eks. stale publiserte regler på én samling) alltid gir
// synlig feil, ikke bare en konsoll-linje.
function onSubscribeError(what) {
  return (err) => {
    console.error(`Kunne ikke lese ${what} (sjekk Firestore-regler):`, err.code, err.message);
    document.dispatchEvent(new CustomEvent("firestore-error", { detail: err }));
  };
}

// Et tomt svar fra cachen betyr «ingenting lagret i nettleseren», ikke «samlingen
// er tom» (v7.53). Uten nett gir Firestore et slikt svar etter rundt 10
// sekunder, og da sa sidene «Teksten er ikke lagt inn ennå» i stedet for å
// vente. De delte lytterne hopper over det, så lasteflaggene settes først når
// serveren har svart eller cachen har dokumenter. Kontaktvarselet
// (js/data/kontakt-vakt.js) forklarer ventetiden.
const tomFraCache = (snapshot) => snapshot.empty && snapshot.metadata.fromCache;

// Lytter på alle artister. Kaller callback hver gang noe endres.
export function subscribeArtists(callback) {
  return onSnapshot(artistsCol, (snapshot) => {
    if (tomFraCache(snapshot)) return;
    callback(artisterFraDok(dokListe(snapshot)));
  }, onSubscribeError("artister"));
}

// Engangs-henting av artistlista. Studentsiden bruker den KUN som reserve når
// den lokale cachen er tom (direkte-besøk uten å ha vært innom forsiden) — den
// trenger navnene til duplikatsjekken, ikke et sanntidsabonnement på hele
// samlingen. NB: getDocs spør SERVEREN når klienten er online (den persistente
// cachen kutter kostnad for lyttere via resume-token, ikke for engangs-get),
// så hvert kall koster en full samlingslesing. Derfor er den en sjelden
// reserve, ikke en hovedvei.
export async function fetchArtists() {
  return artisterFraDok(dokListe(await getDocs(artistsCol)));
}

// Konfig-abonnementet er fjernet (v3.68): instrument-vokabularet — det siste
// som lå i config-dokumentet — er nå INSTRUMENTS-konstanten i limits.js,
// samme mønster som DECADES og sjangertreet. config/settings-dokumentet i
// Firestore leses ikke lenger og kan slettes manuelt.

// ----------------------------------------------------------------------------
//  LÆRER-INNLOGGING (Google / Firebase Auth)
// ----------------------------------------------------------------------------

// Kaller callback med gjeldende bruker (eller null) ved hver endring
export function onAuthChange(cb) {
  return onAuthStateChanged(auth, cb);
}

// Åpner Google-innloggingsvindu
export function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

// Logger ut læreren
export function signOutTeacher() {
  return signOut(auth);
}

// ----------------------------------------------------------------------------
//  STUDENTHANDLINGER
// ----------------------------------------------------------------------------

// Firestore-dokumentet bygges av buildArtistDoc (artist-normalize.js);
// serverTimestamp() kan ikke lages i den rene modulen, så det legges på her.
function artistDocWithTimestamp(data) {
  return { ...buildArtistDoc(data), createdAt: serverTimestamp() };
}

// Legg inn et nytt forslag. Normaliserer inn til ny modell før skriving.
// Sikrer anonym innlogging FØRST: feilet oppstarts-innlogging (forbigående
// nettfeil ved sidelast) fyrer aldri onAuthStateChanged på nytt, så uten dette
// ville økta forbli uinnlogget og hver innsending avvist av reglene til reload.
export async function addArtist(data) {
  await ensureAuth().catch(() => {});
  // ownerUid: avsenderens anonyme uid, så samme nettleser automatisk finner
  // igjen sine egne innsendinger hvis læreren sender dem tilbake (returflyten,
  // v5.13). Tom streng når innloggingen feilet — da virker fortsatt koden.
  const ref = await addDoc(artistsCol, { ...artistDocWithTimestamp(data), ownerUid: auth.currentUser?.uid || "" });
  merkHarSendtInn();
  return ref;
}

// Lærerens nye artist (v6.96, brukervalg 2026-10-13): fra femstegs-skjemaet på
// lærersiden, lagret direkte som aktiv, uten godkjenningskøen. Samme
// dokumentform som importen (buildArtistDoc beholder status active).
export async function addArtistAktiv(data) {
  return addDoc(artistsCol, artistDocWithTimestamp({ ...data, status: "active" }));
}

// Firestore tillater maks 500 operasjoner per batch. ÉN kilde (genre-migrate
// eksporterer den, planPasserIBatch og skrivingen her leser samme tall) — to
// uavhengige konstanter kunne drive fra hverandre, og da ville en plan passert
// forhåndssjekken i editoren og likevel kastet ved kjøring.
const BATCH_LIMIT = BATCH_MAX;

// Legg inn mange artister på én gang (import). Batchet — dramatisk raskere
// enn å skrive ett og ett dokument.
export async function addArtistsBulk(list) {
  for (let i = 0; i < list.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const data of list.slice(i, i + BATCH_LIMIT)) {
      batch.set(doc(artistsCol), artistDocWithTimestamp(data));
    }
    await batch.commit();
  }
  return list.length;
}

// Stem frem et forslag ("svært relevant"). Identiteten hentes internt
// (uid fra anonym innlogging) — reglene avviser alt annet enn egen uid.
// arrayUnion er atomisk på serversiden: ingen transaksjon/retry ved mange
// samtidige stemmer, og et gjentatt klikk (uid allerede i lista) blir en
// ekte no-op i stedet for en falsk feilmelding.
export async function voteUp(artistId) {
  const { uid } = await ensureAuth();
  return updateDoc(doc(db, "artists", artistId), { votedUpBy: arrayUnion(uid) });
}

// Angre positiv stemme (arrayRemove fjerner kun egen uid, atomisk).
export async function undoVoteUp(artistId) {
  const { uid } = await ensureAuth();
  return updateDoc(doc(db, "artists", artistId), { votedUpBy: arrayRemove(uid) });
}

// ----------------------------------------------------------------------------
//  LÆRERHANDLINGER (krever lærerkode i appen)
// ----------------------------------------------------------------------------

// Lærer godkjenner et ventende forslag. updateDoc (ikke setDoc+merge) feiler
// med not-found hvis dokumentet er slettet i mellomtiden, i stedet for å
// gjenopplive det som et tomt spøkelsesdokument (f.eks. ved to lærer-faner).
// Returapparatet (kode, tilbakemelding, kommentar) fjernes når saken er
// avgjort — ellers ble en gammel lærertilbakemelding med i eksporten av en
// artist som for lengst er godkjent. deleteField er no-op der feltene mangler.
// ownerUid beholdes: den er nyttig den dagen studentene får innlogging.
function ryddReturfelter() {
  // Feltnavnene kommer fra RETUR_FELTER (artist-schema.js) — én kilde, så
  // opprydding, eksport og import aldri staver dem ulikt (audit-funn 40).
  // ownerUid ryddes bevisst ALDRI: den er studentens gjenfinning.
  return Object.fromEntries(RETUR_FELTER.map((f) => [f, deleteField()]));
}

export async function teacherApprove(artistId) {
  return updateDoc(doc(db, "artists", artistId), { status: "active", ...ryddReturfelter() });
}

// Lærer avviser et ventende forslag
export async function teacherReject(artistId) {
  return updateDoc(doc(db, "artists", artistId), { status: "removed", removedBy: "teacher", ...ryddReturfelter() });
}

// Sett prioritetsnivå (3=viktigst, 2=viktig, 1=mindre viktig, 0=ingen)
export async function setArtistPriority(artistId, level) {
  return updateDoc(doc(db, "artists", artistId), { priority: level });
}

// Lærer sletter et forslag permanent
export async function teacherDelete(artistId) {
  return deleteDoc(doc(db, "artists", artistId));
}

// Oppdater enkeltfelt på en eksisterende artist (brukt av merge-import).
export async function updateArtistFields(artistId, fields) {
  return updateDoc(doc(db, "artists", artistId), fields);
}

// Slett alle artister (full reset). Batchet.
export async function deleteAllArtists() {
  const snapshot = await getDocs(artistsCol);
  const docs = snapshot.docs;
  for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const d of docs.slice(i, i + BATCH_LIMIT)) batch.delete(d.ref);
    await batch.commit();
  }
  return docs.length;
}

// ----------------------------------------------------------------------------
//  TIÅR- OG UNDERSJANGER-BESKRIVELSER
// ----------------------------------------------------------------------------

export function subscribeDecades(callback) {
  return onSnapshot(decadesCol, (snapshot) => {
    if (tomFraCache(snapshot)) return;
    callback(tiarFraDok(dokListe(snapshot)));
  }, onSubscribeError("tiårsbeskrivelser"));
}

export function subscribeGenreDescs(callback) {
  return onSnapshot(genreDescsCol, (snapshot) => {
    if (tomFraCache(snapshot)) return;
    callback(sjangerbeskrivelserFraDok(dokListe(snapshot)));
  }, onSubscribeError("sjangerbeskrivelser"));
}

export function subscribeEdgeDescs(callback) {
  return onSnapshot(edgeDescsCol, (snapshot) => {
    if (tomFraCache(snapshot)) return;
    callback(koblingerFraDok(dokListe(snapshot)));
  }, onSubscribeError("koblingsbeskrivelser"));
}

// Lagrer beskrivelsen for én kobling (strek i treet). updatedAt som ISO-streng
// (ikke serverTimestamp) så feltet overlever JSON-eksport → import uten å
// endre type — samme regel som story-feltet.
export async function saveEdgeDesc(edgeId, data) {
  return setDoc(doc(db, "edgeDescriptions", edgeId),
    { ...data, updatedAt: new Date().toISOString() }, { merge: true });
}

export function subscribePodcasts(callback) {
  return onSnapshot(podcastsCol, (snapshot) => {
    if (tomFraCache(snapshot)) return;
    // Nyeste øverst, og lærerens egen rekkefølge (v6.48, podkast-rekkefolge.js).
    callback(podkasterFraDok(dokListe(snapshot)));
  }, onSubscribeError("podkaster"));
}

export async function addPodcast(data) {
  return addDoc(podcastsCol, data);
}

// ---- Private notater (v6.50) ----

// Alle notatene som { nøkkel: { tekst, oppdatert } }. Nøkkelen er
// notatNokkel(vis) i presentasjon-modell.js. Feilen går til kalleren, ikke
// til appens felles feilstripe: før reglene er publisert, skal visningen si
// det i notatkortet, ikke over hele lerretet.
export function subscribeNotater(callback, onError) {
  return onSnapshot(notaterCol, (snapshot) => {
    callback(Object.fromEntries(snapshot.docs.map((d) => [d.id, d.data()])));
  }, (err) => {
    console.error("Kunne ikke lese de private notatene (sjekk Firestore-regler):", err.code, err.message);
    onError?.(err);
  });
}

// Tom tekst sletter notatet, så samlingen bare har kort med notater.
export async function lagreNotat(nokkel, tekst) {
  const ref = doc(db, "notater", nokkel);
  const ren = String(tekst || "").trim();
  if (!ren) return deleteDoc(ref);
  return setDoc(ref, { tekst: ren.slice(0, 10000), oppdatert: new Date().toISOString() });
}

// ---- Quizer (v7.65, js/quiz/quiz-lager.js) ----

const QUIZ_OVERSIKT = "oversikt";

export function lyttQuizoversikt(callback, onError) {
  return onSnapshot(doc(quizerCol, QUIZ_OVERSIKT), (s) => callback(s.exists() ? s.data() : null), onError);
}

export async function hentQuiz(id) {
  const s = await getDoc(doc(quizerCol, id));
  return s.exists() ? s.data() : null;
}

export async function hentQuizer() {
  const s = await getDocs(quizerCol);
  return s.docs.filter((d) => d.id !== QUIZ_OVERSIKT).map((d) => ({ id: d.id, data: d.data() }));
}

// Quizene og innslagene deres i oversikten i samme batch, så lista aldri viser
// noe annet enn det som ligger der. post: null sletter quizen. Uten data
// (bare innslaget) rettes oversikten. apen er innslaget i lista studentene ser
// (content/apneQuizer, v7.68), eller null når det skal ut av den.
export async function skrivQuizer(endringer) {
  for (let i = 0; i < endringer.length; i += 400) {
    const batch = writeBatch(db), poster = {}, apne = {};
    for (const { id, data, post, apen } of endringer.slice(i, i + 400)) {
      if (post === null) batch.delete(doc(quizerCol, id));
      else if (data) batch.set(doc(quizerCol, id), data);
      poster[id] = post === null ? deleteField() : post;
      if (apen !== undefined) apne[id] = apen || deleteField();
    }
    batch.set(doc(quizerCol, QUIZ_OVERSIKT), { quizer: poster }, { merge: true });
    if (Object.keys(apne).length) batch.set(doc(contentCol, "apneQuizer"), { quizer: apne }, { merge: true });
    await batch.commit();
  }
}

// ---- Navn fra timen (v5.82) ----

export function subscribeTimeforslag(callback) {
  return onSnapshot(timeforslagCol, (snapshot) => {
    const liste = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    liste.sort((a, b) => String(b.laget || "").localeCompare(String(a.laget || "")));
    callback(liste);
  }, onSubscribeError("navn fra timen"));
}

// Én post: artisten som kom opp, fornavnet på den som foreslo (valgfritt) og
// hvor i visningen det skjedde (valgfritt). Tidspunktet settes her.
export async function addTimeforslag({ artist, student = "", kontekst = "" }) {
  return addDoc(timeforslagCol, {
    artist: String(artist || "").trim().slice(0, 120),
    student: String(student || "").trim().slice(0, 60),
    kontekst: String(kontekst || "").trim().slice(0, 200),
    laget: new Date().toISOString(),
  });
}

export async function deleteTimeforslag(id) {
  return deleteDoc(doc(db, "timeforslag", id));
}

// Import-oppdatering av eksisterende episode (matchet på tittel i importen).
export async function updatePodcast(id, data) {
  return setDoc(doc(db, "podcasts", id), data, { merge: true });
}

export async function deletePodcast(id) {
  return deleteDoc(doc(db, "podcasts", id));
}

// Lærerens flytting (v6.48): de nye order-tallene i én skriving, så lista
// aldri står halvveis omnummerert. update (ikke set) feiler heller enn å lage
// et halvtomt dokument av en episode som ble slettet i en annen fane.
export async function reorderPodcasts(endringer) {
  if (!endringer?.length) return;
  const batch = writeBatch(db);
  for (const { id, order } of endringer) batch.update(doc(db, "podcasts", id), { order });
  return batch.commit();
}

export function subscribeTech(callback) {
  return onSnapshot(techCol, (snapshot) => {
    if (tomFraCache(snapshot)) return;
    callback(innovasjonerFraDok(dokListe(snapshot)));
  }, onSubscribeError("tech"));
}

export async function addTech(data) {
  return addDoc(techCol, data);
}

export async function updateTech(id, data) {
  return setDoc(doc(db, "tech", id), data, { merge: true });
}

export async function deleteTech(id) {
  return deleteDoc(doc(db, "tech", id));
}

export async function saveDecadeDesc(decadeId, data) {
  return setDoc(doc(db, "decades", String(decadeId)), data, { merge: true });
}


// ----------------------------------------------------------------------------
//  MIGRERING AV SJANGERTREET
// ----------------------------------------------------------------------------
//  Utfører en plan fra js/sjangre/genre-migrate.js. Planen er allerede validert og vist
//  for læreren; her skjer bare skrivingen.
//
//  ÉN batch, med vilje: et navnebytte berører seks samlinger, og skrives de hver
//  for seg kan en feil midt i etterlate treet omdøpt mens artistene fortsatt
//  peker på det gamle navnet. Firestore-batcher er atomiske OG kan spenne flere
//  samlinger, så enten går alt gjennom eller ingenting.
//
//  Grensen er 500 operasjoner. En plan over det kan ikke gjøres atomisk, og da
//  avviser vi heller enn å dele den opp — en halvveis migrering er verre enn en
//  som ikke ble gjort. Planleggeren flagger det samme på forhånd
//  (planPasserIBatch), så dette er siste skanse.
export async function runMigrationPlan(ops) {
  const liste = Array.isArray(ops) ? ops : [];
  if (!liste.length) return 0;
  if (liste.length > BATCH_LIMIT) {
    throw new Error(`Migreringen krever ${liste.length} skrivinger, men Firestore tar maks ${BATCH_LIMIT} i én atomisk batch. Del endringen i mindre steg.`);
  }
  const batch = writeBatch(db);
  for (const o of liste) {
    const ref = doc(db, o.coll, String(o.id));
    switch (o.type) {
      case "doc.merge":   batch.set(ref, o.data, { merge: true }); break;
      case "doc.replace": batch.set(ref, o.data); break;
      case "doc.delete":  batch.delete(ref); break;
      case "field.delete": batch.update(ref, { [o.data.felt]: deleteField() }); break;
      default: throw new Error(`Ukjent migreringsoperasjon: ${o.type}`);
    }
  }
  await batch.commit();
  return liste.length;
}

// Lagrer hele sjangertreet (content/genealogy). Brukes av de TRYGGE
// operasjonene i editoren — de som ikke flytter en identitet: ny sjanger, ny
// forelder, ny rad, ny farge, endret fullt navn.
export async function saveGenealogyTree(tree) {
  // Stempelet returneres (v5.35, audit-funn 22): navnebytte-grenene i
  // teacher-genres bruker det til å avgjøre om content-snapshotet har tatt
  // igjen akkurat DENNE lagringen, eller om planen må bygges fra det lokale
  // treet.
  const updatedAt = new Date().toISOString();
  await setDoc(doc(db, "content", "genealogy"), { ...tree, updatedAt });
  return updatedAt;
}

// Skriver mange dokumenter til én samling i batch (merge-set), i stedet for
// én og én skriving — dramatisk raskere ved import. entries = [{ id, data }].
// Returnerer antall skrevne dokumenter.
export async function saveDocsBulk(collectionName, entries) {
  for (let i = 0; i < entries.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const { id, data } of entries.slice(i, i + BATCH_LIMIT)) {
      batch.set(doc(db, collectionName, String(id)), data, { merge: true });
    }
    await batch.commit();
  }
  return entries.length;
}

// Skriver beskrivelse for ETT nivå (meta/main/sub) — resten av dokumentet
// (andre nivåer) beholdes via merge.
export async function saveGenreDescLevel(genreId, level, data) {
  return setDoc(doc(db, "genreDescriptions", genreId), { [level]: data }, { merge: true });
}

// purgeDeadGenreDescFields (rydding av døde `meta`- og flate `description`/
// `kilder`-felter) er fjernet i v4.23: den leste hele genreDescriptions-
// samlingen ved HVER lærer-oppstart for å rydde en tilstand som ikke lenger kan
// oppstå — verifisert mot live-Firestore samme dag (0 av 150 dokumenter), og
// eksport/import skriver nå utelukkende nivåfeltene. Koden ligger i
// git-historikken (t.o.m. v4.22).

// ---------------------------------------------------------------------------
//  De ni engangsmigreringene fra sjanger-/tre-gjennomgangene 2026-07/08
//  (duplikatopprydding, node-label-justering, Trance-doc-id, innholdsnøkler,
//  foreldreløs-opprydding, tre-slanking runde 1+2, omtagging og undersjanger-
//  sletting) er fjernet i v4.19: alle var flagg-guardet i config/migrations,
//  og flaggene er verifisert satt i produksjon (siste kjørt 2026-08-03).
//  Koden ligger i git-historikken (t.o.m. v4.18) om noe må gjenopprettes —
//  flaggdokumentet i Firestore BEHOLDES, så en gammel klient som ikke har
//  fått ny kode ennå fortsatt skipper trygt.
// ---------------------------------------------------------------------------


// Sjangerhistoriene («Sjangerhistorier» i Det store bildet) lagres som
// story-felt på metasjangerens genreDescriptions-dokument — samme
// Firestore-regler og eksport/import som beskrivelsene, ingen egen samling.
// updatedAt som ISO-streng (ikke serverTimestamp) så feltet overlever
// JSON-eksport → import uten å endre type.
export async function saveStoryBody(genreId, body) {
  return setDoc(doc(db, "genreDescriptions", genreId),
    { story: { body, updatedAt: new Date().toISOString() } }, { merge: true });
}

// Sletter historien. Det finnes ingen standardtekst i koden, så historien
// vises som manglende til ny tekst lagres eller importeres. updateDoc feiler
// om dokumentet ikke finnes, men da finnes heller ingen tekst å slette;
// kalleren kan trygt ignorere det.
export async function clearStory(genreId) {
  return updateDoc(doc(db, "genreDescriptions", genreId), { story: deleteField() });
}

// ----------------------------------------------------------------------------
//  INNHOLD (content-samlingen): innholdssidene «Om historie» (omHistorie) og
//  «Røtter før 1910» (rotter) som markdown-light-body, og varmekartets
//  varmenivåer (varmekart.heat = { sjanger: [13 nivåer 0–5 eller null] }).
//  Alt pensuminnhold bor i Firestore — ingen fallback-tekster i koden.
// ----------------------------------------------------------------------------

export function subscribeContent(callback) {
  return onSnapshot(contentCol, (snapshot) => {
    if (tomFraCache(snapshot)) return;
    callback(innholdFraDok(dokListe(snapshot)));
  }, onSubscribeError("innhold"));
}

// Lagrer en innholdsside (editor og import). updatedAt fra data beholdes ved
// import (så backupens tidsstempel overlever), ellers settes nå-tidspunktet.
export async function savePage(pageId, data) {
  return setDoc(doc(db, "content", pageId),
    { ...data, updatedAt: data.updatedAt || new Date().toISOString() });
}

// Fletter felt inn i en innholdsside uten å røre resten (v7.12): overgangen
// som skriver plateselskapenes navn og skrivemåter inn i dokumentene, ved
// siden av teksten som står der.
export async function oppdaterSide(pageId, felt) {
  return setDoc(doc(db, "content", pageId), felt, { merge: true });
}

// Sletter en innholdsside — vises som manglende til ny tekst lagres/importeres.
export async function deletePage(pageId) {
  return deleteDoc(doc(db, "content", pageId));
}

// Kjøreplanene for presentasjonsvisningen (v5.25) — ETT dokument, som
// varmekartet. Siden v5.43 skrives ÉN plan om gangen: merge på planer.<id>
// (setDoc med merge fletter maps per nøkkel og erstatter stopp-lista inne i
// planen), og sletting med deleteField på samme nøkkel. Før ble hele
// planer-feltet skrevet fra skriverens kopi, og en tom eller utdatert kopi
// (content ikke landet ennå, en annen fane) slettet alle de andre planene
// (audit v5.42, funn 4).
const presentasjonerRef = () => doc(db, "content", "presentasjoner");

// Et felt med verdien null slettes fra planen (v7.15: en plan tas ut av
// gruppen sin). Resten flettes inn som før.
const utenNull = (plan) => Object.fromEntries(Object.entries(plan || {})
  .map(([k, v]) => [k, v === null ? deleteField() : v]));

export async function savePlan(id, plan) {
  return setDoc(presentasjonerRef(),
    { planer: { [id]: utenNull(plan) }, updatedAt: new Date().toISOString() }, { merge: true });
}

// Flere planer i ÉN skriving (importen, ny navn på en gruppe): én lesing per
// tilkoblet klient i stedet for én per plan, og alt-eller-ingenting.
export async function savePlaner(planer) {
  const ut = Object.fromEntries(Object.entries(planer || {}).map(([id, p]) => [id, utenNull(p)]));
  return setDoc(presentasjonerRef(),
    { planer: ut, updatedAt: new Date().toISOString() }, { merge: true });
}

export async function deletePlan(id) {
  return setDoc(presentasjonerRef(),
    { planer: { [id]: deleteField() }, updatedAt: new Date().toISOString() }, { merge: true });
}

// Frittstående referanser: kilder som ikke hører til noe kort (en bok læreren
// bygger pensumet på, en podkastserie, en dokumentar). Lagres som ÉN liste i
// content-samlingen — den lastes allerede av alle sidene, så Referanser-kortet
// får dem uten en eneste ekstra dokumentlesning, og reglene for content
// gjelder som de er (ingen nye Firestore-regler å publisere).
export async function saveReferanser(kilder) {
  return setDoc(doc(db, "content", "referanser"),
    { kilder, updatedAt: new Date().toISOString() });
}

// Skriver et UTVALG varmekart-rader uten å røre resten. Leser dagens dokument
// først (ikke lokal state — importen OG celleredigeringen skal være trygg også
// før første snapshot har landet, og to faner skal ikke overskrive hverandre),
// fletter inn radene fra kallet og skriver hele dokumentet tilbake (full skriv,
// ikke felt-stier: sjangernavn kan inneholde «/» og andre tegn som er kronglete
// i Firestore-feltstier). Eneste vei inn til content/varmekart fra både import
// og celleklikk. Returnerer { written, kept, skipped } for kvitteringen.
export async function mergeVarmekartRows(rows) {
  const ref = doc(db, "content", "varmekart");
  const snap = await getDoc(ref);
  const current = (snap.exists() && snap.data().heat) || {};
  const { heat, written, kept, skipped } = mergeHeatRows(current, rows);
  await setDoc(ref, { heat, updatedAt: new Date().toISOString() });
  return { written, kept, skipped };
}


// ----------------------------------------------------------------------------
//  ENDRINGSFORSLAG (studentenes foreslåtte endringer på eksisterende kort)
// ----------------------------------------------------------------------------

// Engangs-henting av alle åpne endringsforslag. Studentsiden bruker denne når
// forslags-editoren åpnes, i stedet for å holde et sanntidsabonnement på hele
// samlingen bare for å låse «Foreslå endring»-knappen.
export async function fetchPendingEdits() {
  const snapshot = await getDocs(pendingEditsCol);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Sanntids-lytter på alle åpne endringsforslag.
export function subscribePendingEdits(callback) {
  return onSnapshot(pendingEditsCol, (snapshot) => {
    const edits = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    edits.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
    callback(edits);
  }, onSubscribeError("endringsforslag"));
}

// Legg inn et endringsforslag. `proposedFields` skal kun inneholde feltene
// som faktisk er endret — UI-koden gjør differansen mot dagens verdier.
// `level` (meta/main/sub) brukes kun av entityType "subgenre", så godkjenning
// vet hvilket nivåfelt i genreDescriptions teksten skal skrives til.
export async function addPendingEdit({ entityType, entityId, entityName, proposedFields, proposedBy, level }) {
  await ensureAuth().catch(() => {});   // se addArtist: selvheler feilet oppstarts-innlogging
  return addDoc(pendingEditsCol, {
    entityType,
    entityId,
    entityName: entityName || "",
    proposedFields: proposedFields || {},
    proposedBy: proposedBy || "Anonym",
    ownerUid: auth.currentUser?.uid || "",   // se addArtist: returflytens gjenfinning
    ...(level ? { level } : {}),
    createdAt: serverTimestamp(),
  }).then((ref) => { merkHarSendtInn(); return ref; });
}

// Nivået et sjangerbeskrivelse-forslag hører til. Eldre forslag mangler
// level-feltet — da gjettes det ut fra om navnet er en tre-sjanger.
// SIKKERHET: level kommer fra studentdokumentet (reglene håndhever ikke
// verdien), så vi godtar KUN "main"/"sub". Alt annet (f.eks. "meta", som
// purgeDeadGenreDescFields siden ville slettet, eller "story"/"updatedAt" som
// lager søppelfelter) faller tilbake til den trygge isMainGenre-gjetningen.
export function genreEditLevel(edit) {
  if (edit.level === "main" || edit.level === "sub") return edit.level;
  return isMainGenre(edit.entityId) ? "main" : "sub";
}

// Lærer godkjenner valgte felter. `approvedKeys` er liste over feltnøklene
// fra `proposedFields` som skal skrives til target-entiteten. Sletter alltid
// hele `pendingEdit`-dokumentet etter behandling.
export async function approvePendingEdit(pendingEditId, approvedKeys) {
  const editRef = doc(db, "pendingEdits", pendingEditId);
  const snap = await getDoc(editRef);
  if (!snap.exists()) return;
  const data = snap.data();

  // Hviteliste: kun felter som lovlig kan foreslås for denne entityType-en
  // slipper gjennom. Stopper at et pendingEdit smugler privilegiefelter
  // (status, priority, votedUpBy, teacherChecked …) inn i måldokumentet via en
  // lærer som godkjenner uvitende.
  const allowed = PROPOSABLE_KEYS[data.entityType] || [];
  let toApply = {};
  for (const k of approvedKeys || []) {
    if (allowed.includes(k) && k in (data.proposedFields || {})) toApply[k] = data.proposedFields[k];
  }

  // Sjangervakt (v5.31, audit-funn 5/6): metasjangeren er et LUKKET vokabular
  // fra treet, og en godkjenning skal aldri kunne skrive inn en som ikke
  // finnes — typisk et forslag skrevet FØR et navnebytte eller en sletting,
  // godkjent etterpå. mainGenre valideres bevisst IKKE strengt: frie
  // undersjanger-tagger ligger i samme felt og er lovlige (jf. rapportens
  // forkastede funn om sub-nivået).
  if (data.entityType === "artist" && toApply.metaGenre
      && !GENEALOGY_META_GENRES.includes(toApply.metaGenre)) {
    throw new Error(`Forslaget peker på metasjangeren «${toApply.metaGenre}», som ikke finnes i treet (lenger). Rett metasjangeren i forslaget, eller avvis det.`);
  }

  // Sjangerbeskrivelser er nivådelte ({ meta/main/sub: { description, … } });
  // et flatt description-felt leses ikke av appen. Pakk derfor inn i riktig nivå.
  if (data.entityType === "subgenre" && Object.keys(toApply).length) {
    toApply = { [genreEditLevel(data)]: toApply };
  }

  const targetRef = pendingEditTargetRef(data.entityType, data.entityId, genreEditLevel(data));
  if (targetRef && Object.keys(toApply).length) {
    // Godkjent endring = ny tekst som ikke er lest (v6.89, brukervalg
    // 2026-10-13): sjekken faller bort, og med «Bare sjekket innhold» på er
    // innholdet borte for studentene til læreren har sjekket det igjen.
    // Artistens sjekk står på kortet og skrives i samme omgang; de andre
    // står i config/teacherChecks (sjekkVedGodkjenning under).
    if (data.entityType === "artist") toApply.teacherChecked = false;
    // artist/tech MÅ finnes fra før — ellers ville merge opprettet et tomt
    // spøkelsesdokument (uten navn/status) hvis forslaget godkjennes etter at
    // målet er slettet. genreDescriptions/decades kan derimot opprettes ved
    // første beskrivelse, så der er merge riktig.
    const mustExist = data.entityType === "artist" || data.entityType === "tech";
    if (mustExist) {
      const targetSnap = await getDoc(targetRef);
      if (!targetSnap.exists()) { await deleteDoc(editRef); return; }
    }
    await setDoc(targetRef, toApply, { merge: true });
    const sjekk = sjekkVedGodkjenning(data);
    if (sjekk) {
      await setDoc(teacherChecksRef, { [sjekk.kategori]: arrayRemove(...sjekk.ider) }, { merge: true })
        .catch((e) => console.warn("Fikk ikke fjernet sjekken etter godkjenningen:", e));
    }
  }
  await deleteDoc(editRef);
}

// Hvilken sjekk i config/teacherChecks et godkjent forslag gjør ugyldig.
// Treets sjangre sjekkes under nodens etikett, så det fulle navnet og
// etiketten fjernes begge. Eksportert for testen.
export function sjekkVedGodkjenning(data) {
  const id = String(data?.entityId || "");
  switch (data?.entityType) {
    case "tech": return { kategori: "tech", ider: [id] };
    case "instrument": return { kategori: "pages", ider: [id] };
    case "decade-society": return { kategori: "decades", ider: [id] };
    case "decade-tech": return { kategori: "decadesTech", ider: [id] };
    case "subgenre": {
      if (genreEditLevel(data) === "sub") return { kategori: "subgenres", ider: [id] };
      const node = findTreeGenreNode(id);
      return { kategori: "genres", ider: [...new Set([id, node?.l].filter(Boolean))] };
    }
    default: return null;
  }
}

// Lærer avviser hele forslaget uten å lagre noe.
export async function rejectPendingEdit(pendingEditId) {
  return deleteDoc(doc(db, "pendingEdits", pendingEditId));
}

// ----------------------------------------------------------------------------
//  RETURFLYT — «send tilbake med kommentar» (v5.13)
// ----------------------------------------------------------------------------
//  Læreren sender en innsending tilbake i stedet for å godkjenne/avvise:
//  status → "returnert", med kommentar og en kort kode. Studenten finner den
//  igjen automatisk (samme nettleser, via ownerUid) eller med koden (annen
//  enhet), retter og sender inn på nytt. Reglenes bevis for ny innsending er
//  KODEN (innsendtKode == returKode), aldri uid — se firestore.rules.
//
//  pendingEdits har ikke hatt status-felt: fravær = åpent. Retur setter
//  "returnert", ny innsending setter "open" — køen leser «ikke returnert».

const RETUR_SAMLING = { artist: "artists", tech: "tech", edit: "pendingEdits" };

// Lærer: send tilbake. Returnerer koden, så dialogen kan vise den.
export async function sendTilbake(type, id, feedback) {
  const kode = genererReturKode();
  await updateDoc(doc(db, RETUR_SAMLING[type], id), {
    status: "returnert",
    teacherFeedback: String(feedback || "").trim(),
    returKode: kode,
    returnedAt: new Date().toISOString(),
    // Nullstilles ved hver retur, så en gammel studentkommentar ikke blir
    // stående og se ut som et svar på den NYE tilbakemeldingen.
    studentComment: "",
  });
  return kode;
}

// Student: ny innsending av et returnert ARTISTforslag. Bygger innholdsfeltene
// gjennom samme normalisering som addArtist, men rører aldri systemfeltene
// (stemmer, prioritet, lærerens retur-felter) — reglene avviser det uansett.
export async function resubmitArtist(id, data, kode, studentComment) {
  await ensureAuth().catch(() => {});
  // INGEN merkHarSendtInn her (audit-funn 24): på enheten som sendte inn står
  // flagget fra før, og på en fremmed enhet (kode-oppslag) er dokumentets
  // ownerUid en annen uid — flagget ville bare gitt tre bortkastede lesinger
  // ved hver eneste sidelast, uten at auto-oppslaget noensinne kan treffe.
  // Koden er uansett veien inn dit. Samme gjelder resubmitTech/PendingEdit.
  // KUN feltene skjemaet sendte (v5.31, audit-funn 4): å skrive alle
  // skjemafeltene tømte stille recordLabel, som studentskjemaet ikke har.
  const felter = resubmitArtistFields(data);
  return updateDoc(doc(db, "artists", id), {
    ...felter,
    proposedBy: data.proposedBy || "Anonym",
    status: "pending",
    innsendtKode: kode,
    studentComment: String(studentComment || "").trim(),
  });
}

// Student: ny innsending av et returnert KORTforslag (tech).
export async function resubmitTech(id, data, kode, studentComment) {
  await ensureAuth().catch(() => {});
  return updateDoc(doc(db, "tech", id), {
    ...data,
    proposedBy: data.proposedBy || "Anonym",
    status: "pending",
    innsendtKode: kode,
    studentComment: String(studentComment || "").trim(),
  });
}

// Student: ny innsending av et returnert ENDRINGSforslag.
export async function resubmitPendingEdit(id, proposedFields, proposedBy, kode, studentComment) {
  await ensureAuth().catch(() => {});
  return updateDoc(doc(db, "pendingEdits", id), {
    proposedFields: proposedFields || {},
    proposedBy: proposedBy || "Anonym",
    status: "open",
    innsendtKode: kode,
    studentComment: String(studentComment || "").trim(),
  });
}

// Tre målrettede spørringer (likhetsfiltre trenger ingen sammensatt indeks).
// Merket med type, så kalleren vet hvilken flyt som skal gjenåpnes.
async function returSporring(felt, verdi) {
  // Parallelt (audit-funn 25): spørringene er uavhengige av hverandre, og
  // serielt betalte hvert oppslag tre nettverksrundturer etter hverandre, et
  // halvt til ett sekund ren venting på skolenett. Lesekostnaden er den samme.
  const biter = await Promise.all(Object.entries(RETUR_SAMLING).map(async ([type, samling]) => {
    const snap = await getDocs(query(
      collection(db, samling),
      where(felt, "==", verdi),
      where("status", "==", "returnert")
    ));
    // Spredningen FØRST: tech-dokumenter bærer sitt eget «type»-felt
    // («innovasjon»/«hendelse»), og det må ikke få overskrive retur-typen
    // herfra — den styrer hvilken editor «Rett og send inn på nytt» åpner
    // (audit v5.19, funn 2).
    // Kortets egen type følger med som kortType (audit v5.42 funn 19): uten
    // den ble en returnert «Viktig hendelse» sendt inn på nytt som
    // «Teknologisk innovasjon», fordi skjemaet ikke kjente «tech».
    return snap.docs.map((d) => ({ ...d.data(), kortType: d.data().type ?? null, type, id: d.id }));
  }));
  return biter.flat();
}

// Studentens egne returer — samme nettleser som sendte inn. Kalles KUN når
// nettleseren faktisk har sendt inn noe (kalleren vokter med localStorage-
// flagget), så forsiden ikke koster tre ekstra lesinger per last for alle.
export async function fetchMineReturer() {
  await ensureAuth().catch(() => {});
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  return returSporring("ownerUid", uid);
}

// Oppslag med kode — annen enhet enn den som sendte inn.
export async function fetchReturMedKode(kode) {
  await ensureAuth().catch(() => {});
  const k = normaliserReturKode(kode);
  if (!k) return [];
  return returSporring("returKode", k);
}

// Ett enkelt artistdokument — brukes når studentsiden åpnes med ?retur=<id>
// (én lesing, ikke hele samlingen).
export async function fetchArtist(id) {
  const snap = await getDoc(doc(db, "artists", id));
  return snap.exists() ? normalizeArtist({ id: snap.id, ...snap.data() }) : null;
}

// Er navnet et sjangernavn appen kjenner på DETTE nivået?
//
// meta/main skriver til kuraterte dokumenter — metasjangernes doc bærer også
// sjangerHISTORIENE — så der kreves treffe i treet. sub er frie undersjangre
// som per definisjon IKKE står i treet, og et sub-forslag skriver bare til
// dokumentets `sub`-felt; der slipper vi alt gjennom.
function kjentSjangernavn(navn, level) {
  const n = String(navn || "").trim().toLowerCase();
  if (!n) return false;
  if (level === "sub") return true;
  const treff = (liste) => (liste || []).some((x) => String(x || "").trim().toLowerCase() === n);
  return treff(GENEALOGY_MAIN_GENRES) || treff(GENEALOGY_META_GENRES) || !!findTreeGenreNode(navn);
}

function pendingEditTargetRef(entityType, entityId, level) {
  switch (entityType) {
    case "artist":         return doc(db, "artists", entityId);
    case "tech":           return doc(db, "tech", entityId);
    // entityType beholdes som «subgenre» for bakoverkompat med eksisterende
    // pendingEdits-dokumenter; målet er nå genreDescriptions-samlingen.
    // entityId er STUDENT-skrevet, akkurat som for instrument og tiår under.
    // Uvalidert kunne et forslag med entityId «Pop» eller et vilkårlig navn få
    // lærerens godkjenning til å merge inn i et hvilket som helst dokument i
    // genreDescriptions — også metasjangernes, der historiene bor. Vi krever
    // derfor at navnet finnes i sjangermodellen (tre-node, metasjanger eller
    // kjent undersjanger) FØR skrivingen får en adresse.
    case "subgenre":
      return kjentSjangernavn(entityId, level) ? doc(db, "genreDescriptions", entityId) : null;
    // Instrumentsammendraget er en innholdsside (content/instrument-<slug>) og
    // kan opprettes ved første godkjente forslag — derfor ikke i mustExist.
    // entityId er STUDENT-skrevet (reglene krever bare en streng), så den MÅ
    // valideres mot instrumentgruppene her: uvalidert kunne et forslag med
    // entityId «omHistorie» fått lærerens godkjenning til å merge {body} rett
    // inn i en annen innholdsside (confused deputy).
    case "instrument":
      return INSTRUMENT_TIMELINE_GROUPS.some((g) => instrumentPageId(g) === entityId)
        ? doc(db, "content", entityId) : null;
    // Samme vern: tiåret må være et av appens tiår.
    case "decade-society":
    case "decade-tech":
      return DECADES.map(String).includes(String(entityId))
        ? doc(db, "decades", String(entityId)) : null;
    default:               return null;
  }
}

// Forslag om et helt nytt innovasjonskort fra student. Markeres med
// `status: "pending"` og venter på lærergodkjenning. Eksisterende
// tech-dokumenter uten status-felt regnes som aktive.
export async function addTechProposal(data) {
  await ensureAuth().catch(() => {});   // se addArtist: selvheler feilet oppstarts-innlogging
  const ref = await addDoc(techCol, {
    ...data,
    status: "pending",
    proposedBy: data.proposedBy || "Anonym",
    ownerUid: auth.currentUser?.uid || "",   // se addArtist: returflytens gjenfinning
    createdAt: serverTimestamp(),
  });
  merkHarSendtInn();
  return ref;
}

export async function approveTech(techId) {
  return updateDoc(doc(db, "tech", techId), { status: "active", ...ryddReturfelter() });
}

// ----------------------------------------------------------------------------
//  SAMLEPAKKEN TIL STUDENTENE (v7.46, js/data/studentpakke.js)
//  Rådataene i kildene, pakken i config og skrivingen av den. Lytterne tar med
//  metadata-endringer, så byggeren ser når dataene er ferske fra serveren (ikke
//  fra den lokale kopien) og ingen lagringer venter. Samme spørring som de
//  andre lytterne på samlingen, så Firestore deler målet og lesingene.
// ----------------------------------------------------------------------------

const ferskt = (s) => !s.metadata.fromCache && !s.metadata.hasPendingWrites;

// callback({ docs, fersk, endret }). dokId gir ett dokument (config/teacherChecks).
export function lyttRaa(samling, dokId, callback, onError) {
  const valg = { includeMetadataChanges: true };
  if (dokId) {
    return onSnapshot(doc(db, samling, dokId), valg, (s) => callback({
      docs: s.exists() ? [{ id: s.id, data: s.data() }] : [], fersk: ferskt(s), endret: true,
    }), onError);
  }
  return onSnapshot(collection(db, samling), valg, (s) => callback({
    docs: dokListe(s), fersk: ferskt(s), endret: s.docChanges().length > 0,
  }), onError);
}

// Tidsstemplene fra pakken (v7.54, pakke-kilde.js) gjenskapes som Firestores
// egne, så de er av samme type som ved direkte lesing.
export const lagTidsstempel = (seconds, nanoseconds) => new Timestamp(seconds, nanoseconds);

// Pakken slik den ligger i config (manifestet og delene).
export function lyttStudentpakke(callback, onError) {
  return onSnapshot(query(collection(db, "config"), where("studentpakke", "==", true)),
    { includeMetadataChanges: true },
    (s) => callback({ docs: dokListe(s), fersk: ferskt(s) }), onError);
}

// Alt i én batch, så studentene aldri ser en halvferdig pakke.
export async function skrivStudentpakke({ sett = [], slett = [] }) {
  const batch = writeBatch(db);
  for (const { id, data } of sett) batch.set(doc(db, "config", id), data);
  for (const id of slett) batch.delete(doc(db, "config", id));
  await batch.commit();
}

const teacherChecksRef = doc(db, "config", "teacherChecks");

export function subscribeTeacherChecks(callback) {
  return onSnapshot(teacherChecksRef, (snap) => {
    callback(sjekkerFraDok(snap.exists() ? snap.data() : null));
  }, onSubscribeError("teacherChecks"));
}

// Kontaktvakten (v7.53, js/data/kontakt-vakt.js): true når serveren har
// bekreftet sjekkene, false når de bare kommer fra cachen. Samme dokument som
// subscribeTeacherChecks, så Firestore deler målet og lesingen med den. På
// lærersiden før innlogging er dette den eneste lytteren: én lesing.
export function lyttServerkontakt(callback, onError) {
  return onSnapshot(teacherChecksRef, { includeMetadataChanges: true },
    (snap) => callback(!snap.metadata.fromCache), onError);
}

export async function setTeacherChecks(data) {
  return setDoc(teacherChecksRef, data, { merge: true });
}

// Signal til den innebygde last-vakten (i HTML) om at datalaget — og dermed
// Firebase-SDK fra gstatic — faktisk lastet. Blir dette flagget aldri satt
// (f.eks. brannmur/captive portal blokkerer gstatic), viser vakten en
// forklarende melding i stedet for en død side.
if (typeof window !== "undefined") window.__pensumReady = true;
