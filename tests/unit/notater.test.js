// Studentens egne notater (v7.63): modellen, kopien og fletting.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  tommeNotater, normaliserNotater, settNotat, slettNotat, settSpor, finnNotat, harNotater, delt,
  sporsmalTekst, flettNotater, NOTAT_TEGN, NOTAT_MAKS,
} from "../../js/egne/notat-modell.js";
import { kopiTekst, lesKopi } from "../../js/egne/egne-kopi.js";
import { tomt as tomListe, lagListe } from "../../js/egne/egne-modell.js";

const med = (...rader) => rader.reduce((d, [vis, tekst, spor, tid]) => settNotat(d, vis, { tekst, spor, navn: vis }, tid).data, tommeNotater());

test("settNotat lagrer, endrer og sletter, og rører ikke det den fikk inn", () => {
  const tom = tommeNotater();
  const a = settNotat(tom, "artist:muddy", { tekst: "Slide  \n", navn: " Muddy   Waters " }, 10);
  assert.equal(a.status, "lagret");
  assert.deepEqual(finnNotat(a.data, "artist:muddy"), { tekst: "Slide", spor: false, navn: "Muddy Waters", endret: 10 });
  assert.equal(harNotater(tom), false);

  const likt = settNotat(a.data, "artist:muddy", { tekst: "Slide" }, 20);
  assert.equal(likt.status, "likt");
  assert.equal(likt.data, a.data, "uendret tekst flytter ikke notatet øverst");

  const b = settNotat(a.data, "artist:muddy", { tekst: "Slide", spor: true }, 30);
  assert.deepEqual(finnNotat(b.data, "artist:muddy"), { tekst: "Slide", spor: true, navn: "Muddy Waters", endret: 30 });

  const c = settNotat(b.data, "artist:muddy", { tekst: "  \n " }, 40);
  assert.equal(c.status, "slettet");
  assert.equal(harNotater(c.data), false);
  assert.equal(settNotat(tom, "artist:muddy", { tekst: " " }).status, "likt");
  assert.equal(slettNotat(tom, "artist:muddy"), tom);
});

test("et spørsmål uten tekst er et notat, og forsvinner når merket tas bort", () => {
  const d = settNotat(tommeNotater(), "tiår:1950", { spor: true, navn: "1950-tallet" }, 1).data;
  assert.equal(delt(d).sporsmal.length, 1);
  assert.equal(harNotater(settSpor(d, "tiår:1950", false, 2)), false);
});

test("samme låt er samme notat, uansett liste og starttid. Bare det som kan stå i en liste, får notat", () => {
  const d = med(["yt:aaaaaaaaaaa:PLx:42", "Hør bassen", false, 1]);
  assert.equal(finnNotat(d, "yt:aaaaaaaaaaa").tekst, "Hør bassen");
  for (const vis of ["", null, "slide:abc", "varmekart", "side:finnesikke"]) {
    assert.equal(settNotat(d, vis, { tekst: "x" }).status, "ugyldig", String(vis));
    assert.equal(finnNotat(d, vis), null);
  }
});

test("grensene: teksten kuttes, og et nytt notat avvises når det er fullt", () => {
  const lang = settNotat(tommeNotater(), "artist:a", { tekst: "x".repeat(NOTAT_TEGN + 50) }, 1).data;
  assert.equal(finnNotat(lang, "artist:a").tekst.length, NOTAT_TEGN);
  const fullt = { v: 1, notater: Object.fromEntries(Array.from({ length: NOTAT_MAKS }, (_, i) => [`artist:n${i}`, { tekst: "x", spor: false, navn: "", endret: i + 1 }])) };
  assert.equal(settNotat(fullt, "artist:ny", { tekst: "y" }).status, "full");
  assert.equal(settNotat(fullt, "artist:n5", { tekst: "y" }).status, "lagret", "de som finnes, kan fortsatt endres");
});

test("normaliserNotater tåler alt, og beholder det som er gyldig", () => {
  for (const raa of [null, 3, "x", [], { notater: [] }, { notater: "x" }]) assert.deepEqual(normaliserNotater(raa), tommeNotater());
  const d = normaliserNotater({ notater: {
    "artist:a": { tekst: "En\r\nto", spor: 1, navn: 5, endret: "i går" },
    "yt:aaaaaaaaaaa": { tekst: "gammel", endret: 1 },
    "yt:aaaaaaaaaaa:PLx": { tekst: "ny", endret: 2 },
    "artist:tom": { tekst: " " }, "artist:null": null, tull: { tekst: "x" }, "__proto__:x": { tekst: "x" },
  } });
  assert.deepEqual(d.notater, {
    "yt:aaaaaaaaaaa": { tekst: "ny", spor: false, navn: "", endret: 2 },
    "artist:a": { tekst: "En\nto", spor: false, navn: "", endret: 0 },
  });
});

test("spørsmålene for seg, sist endret først, og som tekst med navnene slik de er nå", () => {
  const d = med(["artist:a", "Hvorfor?", true, 1], ["artist:b", "Husk", false, 2], ["artist:c", "", true, 3]);
  const { sporsmal, notater } = delt(d);
  assert.deepEqual(sporsmal.map((n) => n.vis), ["artist:c", "artist:a"]);
  assert.deepEqual(notater.map((n) => n.vis), ["artist:b"]);
  assert.equal(sporsmalTekst(sporsmal, (n) => n.vis.slice(7).toUpperCase()), "C\n\nA: Hvorfor?");
});

test("kopien: notatene følger med, det nyeste vinner, og ingenting slettes", () => {
  const her = med(["artist:a", "ny her", false, 20], ["artist:b", "gammel her", false, 5]);
  const der = med(["artist:a", "gammel der", false, 10], ["artist:b", "ny der", true, 15], ["artist:c", "bare der", false, 1]);
  const kopi = lesKopi(kopiTekst(tomListe(), { notater: der }));
  assert.deepEqual(kopi.notater, der, "en kopi med bare notater er en gyldig kopi");
  const r = flettNotater(her, kopi.notater);
  assert.deepEqual([r.nye, r.oppdatert, r.utenPlass], [1, 1, 0]);
  assert.equal(finnNotat(r.data, "artist:a").tekst, "ny her");
  assert.equal(finnNotat(r.data, "artist:b").tekst, "ny der");
  assert.equal(finnNotat(r.data, "artist:c").tekst, "bare der");
  assert.deepEqual(flettNotater(r.data, kopi.notater).nye, 0);

  const enListe = kopiTekst(lagListe(tomListe(), "A").data);
  assert.doesNotMatch(enListe, /notater/, "en delt liste har aldri med notatene");
  assert.deepEqual(lesKopi(enListe).notater, tommeNotater());
});
