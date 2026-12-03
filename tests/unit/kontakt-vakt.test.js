// Kontaktvakten (v7.53, brukerbestilling 2026-12-03): varsel når appen ikke
// når databasen, i stedet for «Laster innhold …» uten forklaring. Logikken
// testes med falske tidtakere; nettlesertesten (tests/e2e/kontakt.spec.mjs)
// stenger Firestore i emulatoren.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kontaktMelding, startKontaktvakt, VENT_MS } from "../../js/data/kontakt-vakt.js";
import { lesJs } from "../helpers/js-filer.js";

function oppsett(t, valg = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const logg = [];
  let svar = null;
  let feil = null;
  const vakt = startKontaktvakt({
    lytt: (cb, onError) => { svar = cb; feil = onError; },
    vis: (tekst, lagret) => logg.push({ vis: tekst, lagret }),
    skjul: () => logg.push("skjul"),
    paaNett: () => true,
    ...valg,
  });
  return { logg, svar: (k) => svar(k), feil: () => feil(new Error("x")), vakt };
}

test("meldingene: årsaken først, og om innholdet står fra nettleseren", () => {
  assert.equal(kontaktMelding(),
    "Får ikke kontakt med databasen. Sjekk nettforbindelsen. Innholdet lastes inn av seg selv når kontakten er tilbake.");
  assert.equal(kontaktMelding({ paaNett: false }),
    "Maskinen er ikke koblet til nettet. Innholdet lastes inn av seg selv når kontakten er tilbake.");
  assert.match(kontaktMelding({ harInnhold: true }), /Du ser innholdet som er lagret i nettleseren/);
  for (const p of [true, false]) for (const h of [true, false]) {
    assert.doesNotMatch(kontaktMelding({ paaNett: p, harInnhold: h }), / [–—] /, "ingen tankestrek");
  }
});

test("serveren svarer i tide: ingen varsel", (t) => {
  const { logg, svar } = oppsett(t);
  t.mock.timers.tick(VENT_MS - 1);
  svar(false); // cachen først
  svar(true);
  t.mock.timers.tick(VENT_MS * 3);
  assert.deepEqual(logg, []);
});

test("ingen kontakt etter ventetiden: varsel, og det forsvinner når serveren svarer", (t) => {
  const { logg, svar } = oppsett(t);
  t.mock.timers.tick(VENT_MS - 1);
  assert.deepEqual(logg, []);
  t.mock.timers.tick(1);
  assert.equal(logg.length, 1);
  assert.match(logg[0].vis, /^Får ikke kontakt med databasen/);
  assert.equal(logg[0].lagret, false);
  svar(true);
  assert.equal(logg.at(-1), "skjul");
  // Tikkeren er stoppet: ingenting tegnes etterpå.
  const n = logg.length;
  t.mock.timers.tick(10000);
  assert.equal(logg.length, n);
});

test("teksten følger med når innholdet lander fra cachen mens varselet står", (t) => {
  let innhold = false;
  const { logg } = oppsett(t, { harInnhold: () => innhold });
  t.mock.timers.tick(VENT_MS);
  assert.equal(logg.at(-1).lagret, false);
  innhold = true;
  t.mock.timers.tick(2000);
  assert.equal(logg.at(-1).lagret, true);
  assert.match(logg.at(-1).vis, /lagret i nettleseren/);
});

test("kontakten blir borte senere: nytt varsel etter ventetiden", (t) => {
  const { logg, svar } = oppsett(t);
  svar(true);
  svar(false);
  t.mock.timers.tick(VENT_MS - 1);
  assert.deepEqual(logg, []);
  // Flere cache-snapshot skyver ikke varselet ut i tid.
  svar(false);
  t.mock.timers.tick(1);
  assert.equal(logg.length, 1);
});

test("en lesefeil stopper vakten: feilbanneret forklarer den", (t) => {
  const { logg, feil } = oppsett(t);
  feil();
  t.mock.timers.tick(VENT_MS * 2);
  assert.deepEqual(logg, []);
});

test("koblingen: alle sidene med de delte samlingene, og lytteren deler dokument med sjekkene", () => {
  const shared = lesJs("shared-data.js");
  // Kontakten meldes av kilden siden leser fra: pakken, eller sjekkene ved direkte lesing.
  assert.match(shared, /startKontaktvakt\(\{\s*lytt: \(cb, onError\) => \{ meldKontakt = cb; kontaktFeil = onError; \},/);
  assert.match(shared, /lyttServerkontakt\(\(k\) => meldKontakt\(k\), \(e\) => kontaktFeil\(e\)\);/);
  assert.match(shared, /onKontakt: \(k\) => meldKontakt\(k\),/);
  const store = lesJs("store.js");
  assert.match(store, /export function lyttServerkontakt[\s\S]*?onSnapshot\(teacherChecksRef, \{ includeMetadataChanges: true \}/);
  assert.match(store, /!snap\.metadata\.fromCache/);
});

test("et tomt svar fra cachen teller ikke som lastet i de delte lytterne", () => {
  const store = lesJs("store.js");
  assert.match(store, /const tomFraCache = \(snapshot\) => snapshot\.empty && snapshot\.metadata\.fromCache;/);
  for (const col of ["artistsCol", "decadesCol", "genreDescsCol", "edgeDescsCol", "podcastsCol", "techCol", "contentCol"]) {
    assert.match(store, new RegExp(`onSnapshot\\(${col}, \\(snapshot\\) => \\{\\n    if \\(tomFraCache\\(snapshot\\)\\) return;`), col);
  }
});
