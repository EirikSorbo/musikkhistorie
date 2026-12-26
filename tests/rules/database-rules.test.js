// ============================================================================
//  REGLENE FOR REALTIME DATABASE (v7.66): Razzia i timen og duellen
// ----------------------------------------------------------------------------
//  Mobilene har ingen innlogging. De skal bare kunne lese det spillet viser,
//  legge inn navnet sitt og ett svar per spørsmål mens tiden går, og aldri se
//  hva andre har svart.
// ============================================================================
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import "firebase/compat/database";

const TID = firebase.database.ServerValue.TIMESTAMP;
const KARI = "kari-000000000000000", OLA = "ola-0000000000000000";
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-pensum",
    database: { host: "127.0.0.1", port: 9000, rules: readFileSync(new URL("../../database.rules.json", import.meta.url), "utf8") },
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearDatabase(); });

const mobil = () => env.unauthenticatedContext().database();
const laerer = (mer = {}) => env.authenticatedContext("laerer", { email: "eirik.sorbo@gmail.com", email_verified: true, firebase: { sign_in_provider: "google.com" }, ...mer }).database();
const student = () => env.authenticatedContext("anon", { firebase: { sign_in_provider: "anonymous" } }).database();
const sett = (sti, v) => env.withSecurityRulesDisabled((c) => c.database().ref(sti).set(v));
const S = "spill/123456";
const iSpm = (mer = {}) => sett(S, { visning: { fase: "spm", n: "q0", start: Date.now() - 1000, slutt: Date.now() + 20000, ...mer }, spillere: { [KARI]: { n: "Kari", t: 1 }, [OLA]: { n: "Ola", t: 1 } } });

test("bare læreren kan lage, styre og lese hele spillet", async () => {
  await assertSucceeds(laerer().ref(`${S}/visning`).set({ fase: "lobby" }));
  await assertSucceeds(laerer().ref("spill").get());
  for (const db of [mobil(), student(), laerer({ email: "noen@example.com" }), laerer({ email_verified: false }), laerer({ firebase: { sign_in_provider: "password" } })]) {
    await assertFails(db.ref(`${S}/visning`).set({ fase: "slutt" }));
    await assertFails(db.ref(S).set(null));
    await assertFails(db.ref("spill").get());
    await assertFails(db.ref(S).get());
  }
});

test("mobilen kan bli med én gang, med et navn, mens spillet er åpent", async () => {
  await assertFails(mobil().ref(`${S}/spillere/${KARI}`).set({ n: "Kari", t: TID }), "spillet finnes ikke");
  await sett(`${S}/visning`, { fase: "lobby" });
  await assertSucceeds(mobil().ref(`${S}/visning`).get());
  await assertFails(mobil().ref(`${S}/spillere/kort`).set({ n: "Kari", t: TID }));
  await assertFails(mobil().ref(`${S}/spillere/${KARI}`).set({ n: "", t: TID }));
  await assertFails(mobil().ref(`${S}/spillere/${KARI}`).set({ n: "x".repeat(41), t: TID }));
  await assertFails(mobil().ref(`${S}/spillere/${KARI}`).set({ n: "Kari", t: 5 }));
  await assertFails(mobil().ref(`${S}/spillere/${KARI}`).set({ n: "Kari", t: TID, poeng: 9000 }));
  await assertSucceeds(mobil().ref(`${S}/spillere/${KARI}`).set({ n: "Kari", t: TID }));
  await assertFails(mobil().ref(`${S}/spillere/${KARI}`).set({ n: "Nytt navn", t: TID }));
  await assertFails(mobil().ref(`${S}/spillere/${KARI}`).remove());
  await sett(`${S}/visning`, { fase: "lobby", stengt: true });
  await assertFails(mobil().ref(`${S}/spillere/${OLA}`).set({ n: "Ola", t: TID }));
  await sett(`${S}/visning`, { fase: "slutt" });
  await assertFails(mobil().ref(`${S}/spillere/${OLA}`).set({ n: "Ola", t: TID }));
});

test("ett svar per spørsmål, bare på spørsmålet som vises, og bare mens tiden går", async () => {
  const svar = (n = "q0", id = KARI, v = "2", t = TID) => mobil().ref(`${S}/svar/${n}/${id}`).set({ v, t });
  await iSpm();
  await assertFails(svar("q0", "ukjent-00000000000000"));
  await assertFails(svar("q1"));
  await assertFails(svar("q0", KARI, "tekst"));
  await assertFails(svar("q0", KARI, 2));
  await assertFails(svar("q0", KARI, "2", 12345));
  await assertSucceeds(svar());
  await assertFails(svar("q0", KARI, "1"));
  await assertSucceeds(svar("q0", OLA, "0,3"));
  await iSpm({ start: Date.now() + 5000 });
  await assertFails(svar(), "før svarene er vist");
  await iSpm({ slutt: Date.now() - 4000 });
  await assertFails(svar(), "etter fristen");
  await iSpm({ slutt: 0 });
  await assertSucceeds(svar("q0", KARI, "1954"));
  await iSpm({ fase: "fasit" });
  await assertFails(svar());
});

test("mobilen ser bare sitt eget navn, svar og resultat", async () => {
  await iSpm();
  await sett(`${S}/svar/q0/${KARI}`, { v: "1", t: 1 });
  await sett(`${S}/stilling/${KARI}`, { p: 900 });
  for (const del of ["spillere", "svar", "svar/q0", "stilling"]) await assertFails(mobil().ref(`${S}/${del}`).get());
  await assertSucceeds(mobil().ref(`${S}/spillere/${KARI}`).get());
  await assertSucceeds(mobil().ref(`${S}/svar/q0/${KARI}`).get());
  await assertSucceeds(mobil().ref(`${S}/stilling/${KARI}`).get());
  await assertFails(mobil().ref(`${S}/stilling/${KARI}`).set({ p: 99999 }));
});

const D = "duell/654321";
const rom = (mer = {}) => ({ oppsett: { quiz: "{}", tid: 20, laget: TID, ...mer }, spillere: { a: { n: "Kari", t: TID } } });

test("duellen: én lager rommet, én til kan bli med, og ingen kan ta over", async () => {
  await assertFails(mobil().ref("duell/12").set(rom()));
  await assertFails(mobil().ref(D).set({ ...rom(), annet: 1 }));
  await assertFails(mobil().ref(D).set(rom({ quiz: "x".repeat(60001) })));
  await assertSucceeds(mobil().ref(D).set(rom()));
  await assertFails(mobil().ref(D).set(rom()), "rommet er i bruk");
  await assertFails(mobil().ref(D).remove());
  await assertFails(mobil().ref("duell").get());
  await assertSucceeds(mobil().ref(D).get());
  await assertFails(mobil().ref(`${D}/start/q0`).set(Date.now() + 2000), "begge må være med");
  await assertFails(mobil().ref(`${D}/spillere/c`).set({ n: "Per", t: TID }));
  await assertSucceeds(mobil().ref(`${D}/spillere/b`).set({ n: "Ola", t: TID }));
  await assertFails(mobil().ref(`${D}/spillere/b`).set({ n: "Per", t: TID }), "duellen er full");
});

test("duellen: spørsmålet starter én gang, og hver spiller svarer én gang i tide", async () => {
  await assertSucceeds(mobil().ref(D).set(rom()));
  await assertSucceeds(mobil().ref(`${D}/spillere/b`).set({ n: "Ola", t: TID }));
  await assertFails(mobil().ref(`${D}/svar/q0/a`).set({ v: "1", t: TID }), "spørsmålet er ikke startet");
  await assertFails(mobil().ref(`${D}/start/q0`).set(Date.now() + 60000));
  await assertSucceeds(mobil().ref(`${D}/start/q0`).set(Date.now()));
  await assertFails(mobil().ref(`${D}/start/q0`).set(Date.now() + 1000));
  await assertSucceeds(mobil().ref(`${D}/svar/q0/a`).set({ v: "1", t: TID }));
  await assertFails(mobil().ref(`${D}/svar/q0/a`).set({ v: "2", t: TID }));
  await assertSucceeds(mobil().ref(`${D}/klar/q0/a`).set(true));
  await sett(`${D}/start/q1`, Date.now() - 25000);
  await assertFails(mobil().ref(`${D}/svar/q1/b`).set({ v: "1", t: TID }), "tiden er ute");
  await assertFails(mobil().ref(`${D}/slutt`).set("tull"));
  await assertSucceeds(mobil().ref(`${D}/slutt`).set("ferdig"));
  await assertSucceeds(mobil().ref(`${D}/neste`).set("111222"));
  await assertSucceeds(mobil().ref(D).remove(), "et ferdig rom kan ryddes");
});

test("duellen: et rom som er eldre enn seks timer, kan brukes på nytt", async () => {
  await sett(D, { oppsett: { quiz: "{}", tid: 20, laget: Date.now() - 7 * 3600000 }, spillere: { a: { n: "Gammel", t: 1 }, b: { n: "Eldre", t: 1 } }, svar: { q0: { a: { v: "1", t: 1 } } } });
  await assertSucceeds(mobil().ref(D).set(rom()));
});
