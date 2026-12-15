// Bryterne i databasen (v6.10, U4): content/synlighet fletter seg inn i
// standarden i feature-flags.js. Bare boolske verdier for kjente nøkler slår
// gjennom; alt annet faller tilbake til standarden.
import "../helpers/seed-model.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { synlighetVerdier, SKJUL_I_STUDENTVISNING, SKJUL_I_HUBEN, PUNKTER_BARE_I_PRESENTASJON } from "../../js/felles/feature-flags.js";

const kilde = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");

test("synlighetVerdier: uten dokument er det standarden", () => {
  const v = synlighetVerdier(null);
  assert.deepEqual(Object.keys(v.student).sort(), Object.keys(SKJUL_I_STUDENTVISNING).sort());
  assert.deepEqual(Object.keys(v.hub).sort(), Object.keys(SKJUL_I_HUBEN).sort());
  assert.equal(v.punkter, PUNKTER_BARE_I_PRESENTASJON);
  assert.deepEqual(synlighetVerdier("tull"), v, "et dokument som ikke er et objekt");
});

test("synlighetVerdier: kjente boolske nøkler overstyrer, resten følger standarden", () => {
  const nokkel = Object.keys(SKJUL_I_STUDENTVISNING)[0];
  const hubNokkel = Object.keys(SKJUL_I_HUBEN)[0];
  const v = synlighetVerdier({
    student: { [nokkel]: !SKJUL_I_STUDENTVISNING[nokkel], ukjent: true, horEtter: "ja" },
    hub: { [hubNokkel]: !SKJUL_I_HUBEN[hubNokkel] },
    punkter: !PUNKTER_BARE_I_PRESENTASJON,
  });
  assert.equal(v.student[nokkel], !SKJUL_I_STUDENTVISNING[nokkel]);
  assert.equal(v.hub[hubNokkel], !SKJUL_I_HUBEN[hubNokkel]);
  assert.equal(v.punkter, !PUNKTER_BARE_I_PRESENTASJON);
  assert.equal("ukjent" in v.student, false, "ukjente nøkler kommer ikke med");
  if ("horEtter" in SKJUL_I_STUDENTVISNING) {
    assert.equal(v.student.horEtter, SKJUL_I_STUDENTVISNING.horEtter, "ikke-boolsk verdi: standarden");
  }
});

// v7.59 (funnet 2026-12-15): før innholdet er lest, viser panelet
// standardverdiene. Et klikk da lagret standarden for alle de andre bryterne
// og skrev over lærerens innstillinger. Bryterne er sperret til innholdet er
// lest, og lagringen avbrytes uten det.
test("bryterne i Synlig for studentene er sperret til innholdet er lest", () => {
  const src = kilde("js/laerer/teacher-desk.js");
  assert.match(src, /const lest = \(\) => !!state\.contentLoaded;/);
  for (const data of ["data-synlig-sjekket", "data-synlig=", "data-guide-del="]) {
    const i = src.indexOf(`<input type="checkbox" ${data}`);
    assert.ok(i > 0, data);
    assert.match(src.slice(i, src.indexOf(">", src.indexOf("}", i + 40) + 1) + 30), /\$\{sperrTilLest\(\)\}>/, `${data} sperres`);
  }
  const start = src.indexOf("async function lagreSynlighet");
  assert.match(src.slice(start, start + 200), /if \(!lest\(\)\) \{ angre\(\); return; \}/);
  const regel = src.indexOf("async function endreSjekketRegel");
  assert.match(src.slice(regel, regel + 120), /if \(!lest\(\)\) \{ boks\.checked = !paa; return; \}/);
});

// v7.59: åpen/lukket på panelene huskes i klikket, ikke i en setTimeout etterpå.
// En omtegning mellom klikket og tidtakeren tegnet panelet lukket igjen.
test("Synlig for studentene og guide-delene husker åpen/lukket i selve klikket", () => {
  const src = kilde("js/laerer/teacher-desk.js");
  assert.match(src, /if \(sum\.parentElement\.open\) openPanels\.delete\("synlighet"\); else openPanels\.add\("synlighet"\);/);
  assert.match(src, /if \(guideSum\.parentElement\.open\) openPanels\.delete\("guide"\); else openPanels\.add\("guide"\);/);
  assert.doesNotMatch(src, /setTimeout\(\(\) => \(d\.open \? openPanels/);
});

// v6.23 (Fable F12): panelet lagrer bare nøklene det har en bryter for, så
// standarden i koden fortsatt gjelder for resten (storeBildet, de åpne
// hubkortene). Før skrev første lagring hele standardobjektet.
test("bryterpanelet lagrer bare nøklene det har en bryter for", () => {
  const src = kilde("js/laerer/teacher-desk.js");
  // Fra v6.89 lagrer begge bryterne (lista og «Bare sjekket innhold») via
  // lagreSynlighet, så det er den som må holde seg til panelets nøkler.
  const start = src.indexOf("async function lagreSynlighet");
  const kropp = src.slice(start, src.indexOf("\n}\n", start));
  assert.match(src.slice(src.indexOf("async function endreSynlighet"), start), /lagreSynlighet\(v,/);
  assert.match(kropp, /PANEL_STUDENT\.map/);
  assert.match(kropp, /PANEL_HUB\.map/);
  assert.match(kropp, /savePage\("synlighet", lagre\)/);
  assert.doesNotMatch(kropp, /savePage\("synlighet", v\)/);
});
