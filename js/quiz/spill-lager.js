// ============================================================================
//  QUIZ — forbindelsen mellom lærerens vindu og mobilene (v7.66)
// ----------------------------------------------------------------------------
//  Det eneste stedet som kjenner Firebase Realtime Database. Den brukes bare
//  mens en quiz pågår, og er valgt fordi den ikke har noen døgnkvote på
//  lesinger, som Firestore har. Taket er 100 samtidige tilkoblinger, så
//  forbindelsen lukkes når spillet er over (kobleFra).
//
//  Mobilene (quiz.html) har ingen innlogging. Hver mobil lager en lang,
//  tilfeldig id, og bare den som kjenner id-en, kan lese det som ligger under
//  den. Reglene står i database.rules.json: læreren skriver spillet, og en
//  mobil kan bare legge inn navnet sitt og ett svar per spørsmål, mens tiden
//  går. Tidspunktet settes av serveren.
//
//  Gjestesperren (store.js) trengs ikke her: en gjest får aldri lest quizene,
//  så spillvinduet åpnes ikke, og reglene slipper bare læreren til.
//
//  På lærersiden brukes samme app og innlogging som resten (store.js starter
//  den). App Check startes ikke for mobilene: håndhevingen er av, og reCAPTCHA
//  ville gjort siden tung. Slås den på for Realtime Database, må det hit.
// ============================================================================

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, connectDatabaseEmulator, ref, get as fbGet, onValue, set as fbSet, update as fbUpdate,
  serverTimestamp, goOffline, goOnline,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "../firebase-config.js";
import { emulatorModus, EMULATOR_KONFIG, EMULATOR_DATABASE } from "../data/emulator.js";

const EMULATOR = emulatorModus();
let db = null;
let avvik = 0;
let kontakt = false;
const lyttere = new Set();

function base() {
  if (db) return db;
  const app = getApps().length ? getApp() : initializeApp(EMULATOR ? EMULATOR_KONFIG : firebaseConfig);
  if (EMULATOR) {
    db = getDatabase(app, `http://${EMULATOR_DATABASE.host}:${EMULATOR_DATABASE.port}/?ns=${EMULATOR_KONFIG.projectId}`);
    connectDatabaseEmulator(db, EMULATOR_DATABASE.host, EMULATOR_DATABASE.port);
  } else db = getDatabase(app, firebaseConfig.databaseURL);
  onValue(ref(db, ".info/serverTimeOffset"), (s) => { avvik = Number(s.val()) || 0; });
  onValue(ref(db, ".info/connected"), (s) => { kontakt = s.val() === true; lyttere.forEach((f) => f(kontakt)); });
  return db;
}

export const TID = serverTimestamp();
export const serverNaa = () => Date.now() + avvik;
export const erTilkoblet = () => kontakt;

// Kalles med true eller false hver gang kontakten endrer seg.
export function onKontakt(f) { base(); lyttere.add(f); f(kontakt); return () => lyttere.delete(f); }

// true når kontakten er der, false hvis den ikke kommer i tide.
export function ventPaaKontakt(ms = 8000) {
  base();
  goOnline(db);
  if (kontakt) return Promise.resolve(true);
  return new Promise((ferdig) => {
    const slutt = (v) => { clearTimeout(t); av(); ferdig(v); };
    const t = setTimeout(() => slutt(false), ms);
    const av = onKontakt((k) => { if (k) setTimeout(() => slutt(true)); });
  });
}

export const kobleFra = () => { if (db) goOffline(db); };

// Leser og lytter. `f` får verdien, eller null når det ikke er noe der.
export const lytt = (sti, f, feil) => onValue(ref(base(), sti), (s) => f(s.val()), feil);
export const les = async (sti) => (await fbGet(ref(base(), sti))).val();

// Firebase godtar ikke undefined, så verdiene renses først.
const rens = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
export const skriv = (sti, verdi) => fbSet(ref(base(), sti), rens(verdi));
export const skrivFlere = (sti, felter) => fbUpdate(ref(base(), sti), rens(felter));
export const slett = (sti) => skriv(sti, null);
