// Gjestevisningen (v7.56, brukerbestilling 2026-12-15): gjestekoden i
// js/gate.js, gjestemodulen i js/data/gjest.js og skrivesperren i
// js/data/store.js. Nettleserflyten prøves i tests/e2e/gjest.spec.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import {
  erGjestemodus, skjulStudentdata, avsluttGjest, GjestFeil, meldBlokkert,
  GJEST_NOKKEL, SKJULT_NAVN, SKJULT_KODE, BLOKKERT_TEKST,
} from "../../js/data/gjest.js";

const rot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const les = (fil) => readFileSync(join(rot, fil), "utf8");

// ---- Gjestemodulen ----------------------------------------------------------

test("erGjestemodus leser bare gjest-flagget sperren setter", () => {
  const før = globalThis.__pensumGate;
  try {
    delete globalThis.__pensumGate;
    assert.equal(erGjestemodus(), false, "uten sperre er ingen gjest");
    globalThis.__pensumGate = { ulast: true, gjest: false };
    assert.equal(erGjestemodus(), false);
    globalThis.__pensumGate = { ulast: true, gjest: "true" };
    assert.equal(erGjestemodus(), false, "bare true teller");
    globalThis.__pensumGate = { ulast: true, gjest: true };
    assert.equal(erGjestemodus(), true);
  } finally {
    globalThis.__pensumGate = før;
  }
});

test("skjulStudentdata tar bort navnet, kommentarene og kodene, og lar resten stå", () => {
  const a = {
    id: "x", name: "Howlin' Wolf", proposedBy: "Kari", studentComment: "Jeg rettet årstallet.",
    teacherFeedback: "Sjekk årstallet.", returKode: "ABC123", innsendtKode: "ABC123", status: "pending",
  };
  const ut = skjulStudentdata(a);
  assert.deepEqual(ut, {
    id: "x", name: "Howlin' Wolf", proposedBy: SKJULT_NAVN, studentComment: "",
    teacherFeedback: "", returKode: SKJULT_KODE, innsendtKode: SKJULT_KODE, status: "pending",
  });
  assert.equal(a.proposedBy, "Kari", "originalen endres ikke");
});

test("skjulStudentdata legger ikke til felt som mangler, og lar «Anonym» stå", () => {
  assert.deepEqual(skjulStudentdata({ id: "y", name: "Bessie" }), { id: "y", name: "Bessie" });
  assert.deepEqual(skjulStudentdata({ id: "z", proposedBy: "Anonym" }), { id: "z", proposedBy: "Anonym" });
  assert.equal(skjulStudentdata(null), null);
});

test("avsluttGjest glemmer gjestekoden i begge lagrene og slår av flagget", () => {
  const lager = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  };
  const før = { ls: globalThis.localStorage, ss: globalThis.sessionStorage, gate: globalThis.__pensumGate };
  try {
    globalThis.localStorage = lager();
    globalThis.sessionStorage = lager();
    localStorage.setItem(GJEST_NOKKEL, "1");
    sessionStorage.setItem(GJEST_NOKKEL, "1");
    localStorage.setItem("pensum-klasse", "2");
    globalThis.__pensumGate = { ulast: true, gjest: true };
    avsluttGjest();
    assert.equal(localStorage.getItem(GJEST_NOKKEL), null);
    assert.equal(sessionStorage.getItem(GJEST_NOKKEL), null);
    assert.equal(localStorage.getItem("pensum-klasse"), "2", "klassekoden står");
    assert.equal(erGjestemodus(), false);
  } finally {
    globalThis.localStorage = før.ls;
    globalThis.sessionStorage = før.ss;
    globalThis.__pensumGate = før.gate;
  }
});

test("GjestFeil har koden «gjest» og beskjeden gjesten ser", () => {
  const f = new GjestFeil();
  assert.ok(f instanceof Error);
  assert.equal(f.code, "gjest");
  assert.equal(f.message, BLOKKERT_TEKST);
});

test("meldBlokkert viser én beskjed med role=status, også ved flere forsøk", () => {
  const barn = [];
  const lagEl = () => ({ attrs: {}, hidden: true, setAttribute(k, v) { this.attrs[k] = v; } });
  const dok = {
    body: { appendChild: (el) => barn.push(el) },
    createElement: lagEl,
    getElementById: (id) => barn.find((el) => el.id === id) || null,
  };
  meldBlokkert({ dok, varighet: 5 });
  meldBlokkert({ dok, varighet: 5 });
  assert.equal(barn.length, 1, "beskjeden stables ikke");
  assert.equal(barn[0].attrs.role, "status");
  assert.equal(barn[0].textContent, BLOKKERT_TEKST);
  assert.equal(barn[0].hidden, false);
});

// ---- Skrivesperren i datalaget ----------------------------------------------

function jsFiler(mappe) {
  const ut = [];
  for (const navn of readdirSync(mappe)) {
    const sti = join(mappe, navn);
    if (statSync(sti).isDirectory()) ut.push(...jsFiler(sti));
    else if (navn.endsWith(".js")) ut.push(sti);
  }
  return ut;
}

const SKRIV = ["addDoc", "setDoc", "updateDoc", "deleteDoc", "writeBatch", "runTransaction"];

test("bare store.js importerer fra Firestore, og skrivefunksjonene der er sperret", () => {
  for (const fil of jsFiler(join(rot, "js"))) {
    const kilde = readFileSync(fil, "utf8");
    if (!kilde.includes("firebase-firestore.js")) continue;
    assert.equal(relative(rot, fil), join("js", "data", "store.js"),
      `${relative(rot, fil)} importerer Firestore direkte, forbi skrivesperren for gjester`);
  }
  const store = les("js/data/store.js");
  const importen = store.slice(0, store.indexOf('from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js"'));
  for (const f of SKRIV) {
    const navn = new RegExp(`\\b${f}\\b(?!\\s+as\\s+fs${f[0].toUpperCase()}${f.slice(1)})`);
    assert.doesNotMatch(importen.replace(/\/\/.*$/gm, ""), navn, `${f} må importeres som fs${f[0].toUpperCase()}${f.slice(1)}`);
  }
  // fs-utgavene brukes bare der sperren lages.
  const bruk = [...store.matchAll(/\bfs(AddDoc|SetDoc|UpdateDoc|DeleteDoc|WriteBatch)\b/g)].length;
  assert.equal(bruk, 10, "hver fs-funksjon skal stå to steder: i importen og i sperret(...)");
  assert.match(store, /const addDoc = sperret\(fsAddDoc\);/);
  assert.match(store, /const setDoc = sperret\(fsSetDoc\);/);
  assert.match(store, /const updateDoc = sperret\(fsUpdateDoc\);/);
  assert.match(store, /const deleteDoc = sperret\(fsDeleteDoc\);/);
  assert.match(store, /batch\.commit = sperret\(batch\.commit\.bind\(batch\)\);/);
  assert.match(store, /return erGjestemodus\(\) && !laererInnlogget\(\);/);
});

// ---- Gjestekoden i sperren ----------------------------------------------------

// Kjører gate.js i en sandkasse med et minimalt dokument og lagret tilstand.
function kjorSperre(lagret) {
  const m = new Map(Object.entries(lagret));
  const klasser = new Set();
  const vindu = {
    localStorage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    document: {
      readyState: "loading",
      documentElement: { classList: { add: (k) => klasser.add(k), remove: (k) => klasser.delete(k) } },
      addEventListener: () => {},
      getElementById: () => null,
    },
    location: { search: "", href: "https://historieappen.no/teacher.html" },
  };
  vindu.window = vindu;
  vm.runInNewContext(les("js/gate.js"), vindu);
  return { gate: vindu.__pensumGate, laast: klasser.has("pensum-locked") };
}

test("sperren: lagret gjestekode låser opp som gjest, klassekoden som student", () => {
  const gjest = kjorSperre({ "pensum-gjest": "1" });
  assert.equal(gjest.laast, false);
  assert.equal(gjest.gate.ulast, true);
  assert.equal(gjest.gate.gjest, true);

  const student = kjorSperre({ "pensum-klasse": "2" });
  assert.equal(student.laast, false);
  assert.equal(student.gate.gjest, false);

  const ingen = kjorSperre({});
  assert.equal(ingen.laast, true);
  assert.equal(ingen.gate.gjest, false);

  const gammel = kjorSperre({ "pensum-gjest": "0" });
  assert.equal(gammel.laast, true, "en gammel gjestekode slipper ikke inn");
});

test("sperren: gjestekoden har eget salt, egen hash og egen lagringsnøkkel", () => {
  const g = les("js/gate.js");
  const salt = [...g.matchAll(/salt: "([^"]+)"/g)].map((x) => x[1]);
  const hash = [...g.matchAll(/hash: "([0-9a-f]{64})"/g)].map((x) => x[1]);
  assert.equal(salt.length, 2);
  assert.equal(hash.length, 2);
  assert.notEqual(salt[0], salt[1]);
  assert.notEqual(hash[0], hash[1]);
  assert.match(g, /var GJEST_KEY = "pensum-gjest";/);
  assert.equal(GJEST_NOKKEL, "pensum-gjest", "gate.js og gjest.js bruker samme nøkkel");
  // Uten WebCrypto slippes man inn som student, aldri som gjest.
  assert.match(g, /if \(!subtle\) return Promise\.resolve\("klasse"\);/);
  assert.match(g, /\.catch\(function \(\) \{ return "klasse"; \}\)/);
});

// ---- Lærersiden ---------------------------------------------------------------

test("lærersiden: gjesten starter først når innloggingen er avklart, og leser ikke det private", () => {
  const t = les("js/teacher.js");
  assert.match(t, /if \(!authAvklart \|\| laererInne \|\| state\.started \|\| !erGjestemodus\(\)\) return;/);
  assert.match(t, /initNotater\(\{ erLaererNaa: \(\) => !gjestOkt \}\);/);
  assert.match(t, /gjest: gjestOkt,/);
  assert.match(t, /if \(!gjestOkt\) migrerPlateselskaper\(\);/);
  assert.match(t, /state\.pendingEdits = gjestOkt \? edits\.map\(skjulStudentdata\) : edits;/);
  // Navn fra timene og notatene startes bare utenfor gjestemodus.
  const blokk = t.slice(t.indexOf("if (gjestOkt) {\n    state.timeforslag = [];"));
  const slutt = blokk.indexOf("\n  }\n");
  assert.ok(blokk.slice(0, slutt).includes("} else {\n    subscribeTimeforslag("), "timeforslag i else-grenen");
  assert.ok(blokk.slice(0, slutt).includes("subscribeNotater("), "notatene i else-grenen");
  const html = les("teacher.html");
  assert.doesNotMatch(html, /id="gjest-banner"/, "beskjeden er et vindu ved start, ikke et banner");
  assert.match(html, /<button type="button" id="gjest-avslutt" class="btn ghost small" hidden>Avslutt gjestevisning<\/button>/);
  assert.match(t, /melding\("Du ser lærervisningen og kan åpne alt, men ingenting du gjør blir lagret\.", \{ tittel: "Gjestevisning" \}\);/);
  assert.match(t, /sessionStorage\.getItem\(GJEST_VELKOMMEN\) === "1"/, "vinduet vises én gang per fane");
});
