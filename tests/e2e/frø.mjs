// ============================================================================
//  TESTDATAENE FOR NETTLESERTESTENE (v7.13)
// ----------------------------------------------------------------------------
//  Et lite, fast pensum i Firebase-emulatoren (prosjekt demo-pensum): tre
//  artister, sjangertreet fra frøet, to plateselskaper uten navn (som de 13
//  første live før v7.12), et tiår, guiden og lærerhåndboken. Hver testfil
//  starter med såFrø(), så testene ikke avhenger av hverandre.
//
//  lesDok og lesSamling leser rett fra emulatoren, forbi reglene, så testene
//  kan sjekke hva appen faktisk skrev.
//
//  Samlepakken (v7.54): studentsidene leser studentversjonen i config. Etter
//  såFrø og hver skrivDok i en kilde bygges den derfor med den samme rene
//  funksjonen som lærerens nettleser bruker (byggPakke), så alle testene
//  kjører mot pakken slik studentene gjør. såFrø({ pakke: false }) lar være,
//  for testene av byggeren og av reserven.
// ============================================================================
import { readFileSync } from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { SEED_DOC } from "../helpers/seed-model.js";
import {
  PAKKE_KILDER, MANIFEST_ID, byggPakke, manifestDok, delDok, delDokId,
} from "../../js/data/studentpakke-modell.js";

export const PROSJEKT = "demo-pensum";
let env = null;

async function miljo() {
  if (env) return env;
  env = await initializeTestEnvironment({
    projectId: PROSJEKT,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"),
    },
  });
  return env;
}

const ARTIST = {
  status: "active", votedUpBy: [], priority: 0, teacherChecked: false, removedBy: null,
  birthYear: null, deathYear: null, influenceEnd: null, imageUrl: "", imageCredit: "",
  keyWorks: [], subGenre: [], addedYear: 2026, proposedBy: "Læreren",
};

export const ARTISTER = {
  muddy: {
    ...ARTIST, name: "Muddy Waters", gender: "mann", metaGenre: "Blues", instrument: "Gitar",
    mainGenre: ["Electric blues"], subGenre: ["Chicago blues"], influenceStart: 1948, influenceEnd: 1960,
    geography: "Chicago", recordLabel: "Chess", priority: 3, teacherChecked: true,
    description: "Muddy Waters tok deltabluesen med seg til Chicago og gjorde den elektrisk.",
    musicExamples: [{ label: "Hoochie Coochie Man", url: "https://www.youtube.com/watch?v=abcdefghijk", sentral: true }],
    kilder: [{ text: "Store norske leksikon", url: "https://snl.no/Muddy_Waters" }],
  },
  bessie: {
    ...ARTIST, name: "Bessie Smith", gender: "kvinne", metaGenre: "Blues", instrument: "Vokal",
    mainGenre: ["Blues"], influenceStart: 1923, influenceEnd: 1933, geography: "Chattanooga",
    recordLabel: "Columbia", description: "Bessie Smith var den mest solgte bluessangeren på 1920-tallet.",
    musicExamples: [], kilder: [{ text: "Britannica", url: "https://www.britannica.com/biography/Bessie-Smith" }],
  },
  otis: {
    ...ARTIST, name: "Otis Redding", gender: "mann", metaGenre: "R&B", instrument: "Vokal",
    mainGenre: ["Soul"], influenceStart: 1962, influenceEnd: 1967, geography: "Macon",
    recordLabel: "Volt", description: "Otis Redding var soulens store stemme på Stax.",
    musicExamples: [], kilder: [],
  },
};

export const INNHOLD = {
  genealogy: SEED_DOC,
  // Plateselskapene og alle hubkortene er synlige for studentene i testene.
  synlighet: {
    student: { utskrift: false, viktighetsgrad: false, merking: true, koblingsbeskrivelser: false, metasjangerhistorier: false, fraTimene: true, usjekket: false, horEtter: false },
    hub: { "sb-rotter": false, "sb-referanser": false, "sb-himmel": false, "sb-historier": false, "sb-guide": false, "sb-om-historie": false, "sb-plateselskaper": false },
    punkter: true,
    guide: ["Forsiden"],
  },
  // Som live før v7.12: tekst og fakta, men ikke noe navn i dokumentet.
  "plateselskap-chess": { body: "Chess ga ut Muddy Waters i Chicago.", fakta: { grunnlagt: "1950", sted: "Chicago" } },
  "plateselskap-stax": { body: "Stax og søstermerket Volt laget soul i Memphis.", fakta: { grunnlagt: "1957", sted: "Memphis" } },
  appGuide: { body: "Velkommen til appen.\n\n### Forsiden\nSlik bruker du forsiden.\n\n### Søk\nSlik søker du." },
  laererHandbok: { body: "Håndboken for læreren.\n\n### Skrivebordet\nSlik bruker du Skrivebordet." },
};

let medPakke = true;

export async function såFrø({ pakke = true } = {}) {
  medPakke = pakke;
  const e = await miljo();
  await e.clearFirestore();
  await e.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [id, a] of Object.entries(ARTISTER)) await db.collection("artists").doc(id).set(a);
    for (const [id, d] of Object.entries(INNHOLD)) await db.collection("content").doc(id).set(d);
    await db.collection("decades").doc("1950").set({ society: "Etterkrigstid og ungdomskultur.", tech: "Vinylsingelen kom.", kilder: [] });
    await db.collection("genreDescriptions").doc("Electric blues").set({ main: { description: "Elektrisk blues fra Chicago." } });
    await db.collection("config").doc("teacherChecks").set({});
  });
  if (medPakke) await byggTestpakke();
}

// Studentversjonen av det som ligger i emulatoren nå, skrevet som læreren
// ville skrevet den: bare delene, i én batch, og nødbryteren beholdes.
export async function byggTestpakke({ aktiv } = {}) {
  const raa = {};
  for (const k of PAKKE_KILDER) {
    if (k.dok) {
      const d = await lesDok(k.samling, k.dok);
      raa[k.id] = d ? [{ id: k.dok, data: d }] : [];
    } else {
      raa[k.id] = await lesRaa(k.samling);
    }
  }
  const pakke = byggPakke(raa);
  const e = await miljo();
  await e.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const gamle = await db.collection("config").where("studentpakke", "==", true).get();
    const forrige = gamle.docs.find((d) => d.id === MANIFEST_ID)?.data();
    const nye = new Set(pakke.deler.map((d) => delDokId(d.id)));
    const batch = db.batch();
    for (const d of gamle.docs) if (d.id !== MANIFEST_ID && !nye.has(d.id)) batch.delete(d.ref);
    for (const d of pakke.deler) batch.set(db.collection("config").doc(delDokId(d.id)), delDok(d));
    batch.set(db.collection("config").doc(MANIFEST_ID), manifestDok(pakke, {
      aktiv: typeof aktiv === "boolean" ? aktiv : forrige?.aktiv !== false,
      bygget: new Date().toISOString(),
      appVersjon: "test",
    }));
    await batch.commit();
  });
}

const erKilde = (samling, id) => PAKKE_KILDER.some((k) => k.samling === samling && (!k.dok || k.dok === id));

export async function lesDok(samling, id) {
  const e = await miljo();
  let ut = null;
  await e.withSecurityRulesDisabled(async (ctx) => {
    const s = await ctx.firestore().collection(samling).doc(id).get();
    ut = s.exists ? s.data() : null;
  });
  return ut;
}

export async function lesSamling(samling) {
  const e = await miljo();
  let ut = [];
  await e.withSecurityRulesDisabled(async (ctx) => {
    const s = await ctx.firestore().collection(samling).get();
    ut = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  return ut;
}

// Som lesSamling, men med innholdet for seg: [{ id, data }], slik
// studentpakke-modell.js tar det (v7.46).
export async function lesRaa(samling) {
  const e = await miljo();
  let ut = [];
  await e.withSecurityRulesDisabled(async (ctx) => {
    const s = await ctx.firestore().collection(samling).get();
    ut = s.docs.map((d) => ({ id: d.id, data: d.data() }));
  });
  return ut;
}

export async function rydd() {
  if (env) await env.cleanup();
  env = null;
}

// Skriver et dokument forbi reglene, for å sette opp en tilstand (for
// eksempel et forslag som venter) uten å gå gjennom skjermbildene.
// { pakke: false } lar pakken stå, som når ingen lærerside er åpen.
export async function skrivDok(samling, id, data, { pakke = true } = {}) {
  const e = await miljo();
  await e.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection(samling).doc(id).set(data);
  });
  if (pakke && medPakke && erKilde(samling, id)) await byggTestpakke();
}
