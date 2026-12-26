// Duellen (v7.69): spørsmålene i rommet, poengene, og fasene begge mobilene
// regner ut av det samme rommet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nyDuell, lesDuell, duellSporsmal, poengFor, lesetid, tilstand, skalStarte } from "../../js/quiz/duell-modell.js";
import { lesQuiz, soloSporsmal, tilRazzia } from "../../js/quiz/quiz-modell.js";
import { nyttSpill, synlig, poengFor as razziaPoeng } from "../../js/quiz/spill-modell.js";
import { nyRunde, svarPaa, videre, poeng } from "../../js/quiz/solo-modell.js";

const uendret = () => 0.999999;
const QUIZ = {
  ...lesQuiz({ subject: "Prøve", questions: [
    { type: "single", question: "En?", answers: ["a", "b", "c", "d"], solutions: [1], note: "Fordi b.", historieapp: { kort: "artist:muddy" } },
    { type: "multi", question: "Flere?", answers: ["a", "b", "c", "d"], solutions: [0, 2] },
    { type: "estimation", question: "År?", answers: [], solutions: [1954], options: { min: 1930, max: 1970, step: 1, margin: 2 }, historieapp: { enhet: "år" } },
  ] }), id: "qprove1",
};
QUIZ.sporsmal.forEach((q) => { q.sjekket = true; });
const D = lesDuell(JSON.stringify(nyDuell(QUIZ, { tilfeldig: uendret })));
const [EN, FLERE, AAR] = D.sporsmal;
const s = (svar, ms = 0) => ({ svar: [svar], ms });

test("spørsmålene pakkes med det duellen trenger, og leses tilbake", () => {
  assert.equal(D.tittel, "Prøve");
  assert.deepEqual(D.sporsmal.map((q) => q.type), ["single", "multi", "estimation"]);
  assert.equal(EN.kort, "artist:muddy");
  assert.deepEqual(AAR.options, { min: 1930, max: 1970, step: 1 });
  assert.equal(nyDuell(QUIZ, { antall: 2 }).sporsmal.length, 2);
  // Omkampen lages av det som alt ligger i rommet.
  assert.deepEqual(lesDuell(JSON.stringify(nyDuell(D, { tilfeldig: uendret }))), D);
  const stor = { ...QUIZ, sporsmal: Array.from({ length: 90 }, () => ({ ...QUIZ.sporsmal[0], note: "x".repeat(900) })) };
  assert.ok(JSON.stringify(nyDuell(stor, { antall: 90 })).length <= 60000);
});

test("et rom med noe annet enn en quiz avvises", () => {
  for (const x of [undefined, "", "{}", "[]", '{"sporsmal":[]}', '{"sporsmal":[{"type":"single","question":"Q","answers":["a","b"],"solutions":[7]}]}', '{"sporsmal":[{"type":"estimation","question":"Q","solutions":[1],"options":{"min":5,"max":5}}]}']) assert.equal(lesDuell(x), null, String(x));
});

test("samme quiz, med alle spørsmålstypene, virker i timen, alene, i duell og i Razzia", () => {
  const n = QUIZ.sporsmal.length;
  const riktig = (q) => (q.type === "single" ? [q.solutions[0]] : q.solutions);
  // I timen: et riktig svar med en gang gir 1000 på alle.
  const spill = { ...nyttSpill(QUIZ, { kode: "123456" }), fase: "spm" };
  spill.sporsmal.forEach((q, nr) => {
    spill.start[nr] = 1000; spill.nr = nr;
    assert.equal(synlig(spill).fasit, undefined);
    assert.equal(razziaPoeng(spill, nr, { [`q${nr}`]: { x: { v: riktig(q).join(","), t: 1000 } } }, 1).x.poeng, 1000);
  });
  // Alene.
  let r = nyRunde(QUIZ, soloSporsmal(QUIZ));
  for (const q of r.sporsmal) r = videre(svarPaa(r, q.type === "estimation" ? { tekst: "1954" } : { valg: riktig(q) }));
  assert.equal(poeng(r), n);
  // I duell.
  const d = lesDuell(JSON.stringify(nyDuell(QUIZ)));
  assert.equal(d.sporsmal.length, n);
  for (const q of d.sporsmal) assert.deepEqual(poengFor(q, [s(q.solutions[0]), null], 20), [1000, 0]);
  // Til Razzia.
  assert.equal(tilRazzia(QUIZ).questions.length, n);
});

test("lyd og video er ikke med, bilder på nett er", () => {
  const med = (media) => duellSporsmal({ ...QUIZ, sporsmal: [{ ...QUIZ.sporsmal[0], media }] }).length;
  assert.deepEqual([med(undefined), med({ type: "image", url: "https://x.no/a.png" }), med({ type: "image", url: "/media/a.png" }), med({ type: "audio", url: "https://x.no/a.mp3" }), med({ type: "video", url: "https://youtu.be/6CSiU0j_lFA" })], [1, 1, 0, 0, 0]);
});

test("poengene: fart gir 1000 ned til 500, ett av flere riktige holder", () => {
  assert.deepEqual(poengFor(EN, [s(1), s(1, 20000)], 20), [1000, 500]);
  assert.deepEqual(poengFor(EN, [s(1, 10000), s(0)], 20), [750, 0]);
  assert.deepEqual(poengFor(EN, [s(1, 21400), null], 20), [500, 0], "sendt i siste liten, kommet litt etter");
  assert.deepEqual(poengFor(FLERE, [s(2), s(1)], 20), [1000, 0]);
  assert.deepEqual(poengFor({ ...EN, penalty: 100 }, [s(0), null], 20), [-100, 0]);
});

test("poengene ved tallsvar: blink gir alt, nærmest gir 80 prosent, likt gir begge", () => {
  assert.deepEqual(poengFor(AAR, [s(1954), s(1953)], 20), [1000, 0]);
  assert.deepEqual(poengFor(AAR, [s(1950), s(1960)], 20), [800, 0]);
  assert.deepEqual(poengFor(AAR, [s(1950), s(1958)], 20), [800, 800]);
  assert.deepEqual(poengFor(AAR, [null, s(1931)], 20), [0, 800]);
  assert.deepEqual(poengFor(AAR, [null, null], 20), [0, 0]);
  const steg = { ...AAR, options: { min: 1930, max: 1970, step: 5 } };
  assert.deepEqual(poengFor(steg, [s(1955), s(1950)], 20), [1000, 0], "nærmeste mulige på linja er blink");
});

test("fasene følger av rommet og klokka, likt for begge", () => {
  const rom = { oppsett: { tid: 20 }, spillere: { a: { n: "Kari", t: 1 } } };
  const t = (naa) => tilstand(D, rom, naa);
  assert.equal(t(0).fase, "venter");
  rom.spillere.b = { n: "Ola", t: 2 };
  assert.ok(t(0).fase === "start" && skalStarte(t(0)));
  rom.start = { q0: 10000 };
  assert.deepEqual([5000, 10000, 29999, 30000, 31499, 31500].map((x) => t(x).fase), ["les", "svar", "svar", "ute", "ute", "fasit"]);
  rom.svar = { q0: { a: { v: "1", t: 12000 } } };
  assert.equal(t(13000).fase, "svar");
  assert.deepEqual(t(13000).poeng, [0, 0], "poengene kommer først med fasiten");
  rom.svar.q0.b = { v: "0", t: 14000 };
  assert.equal(t(14000).fase, "fasit", "begge har svart, så ingen trenger å vente");
  assert.deepEqual(t(14000).poeng, [950, 0]);
  rom.klar = { q0: { a: true } };
  assert.ok(!skalStarte(t(14000)));
  rom.klar.q0.b = true;
  assert.ok(skalStarte(t(14000)));
  rom.start.q1 = 20000; rom.start.q2 = 60000;
  rom.svar.q2 = { b: { v: "1954", t: 61000 }, a: { v: "1950", t: 61000 } };
  const slutt = t(62000);
  assert.deepEqual([slutt.fase, slutt.nr, slutt.poeng], ["fasit", 2, [950, 1000]]);
  assert.ok(!skalStarte(slutt));
  assert.deepEqual(slutt.runder[1].svar, [null, null]);
});

test("rommet med tull i: svar som ikke finnes og ugyldig kode teller ikke", () => {
  const rom = { oppsett: { tid: 20 }, spillere: { a: { n: " Kari " }, b: { n: "Ola" } }, start: { q0: 1000 }, svar: { q0: { a: { v: "9", t: 1100 }, b: { v: "1", t: 1100 } } }, neste: "12" };
  const t = tilstand(D, rom, 2000);
  assert.deepEqual([t.navn, t.neste, t.runder[0].svar[0], t.fase], [["Kari", "Ola"], "", null, "svar"]);
});

test("lesetiden øker med lengden, og det første spørsmålet får mer", () => {
  assert.equal(lesetid({ question: "Kort?" }, 1), 2200);
  assert.equal(lesetid({ question: "x".repeat(400) }, 1), 6000);
  assert.ok(lesetid({ question: "x".repeat(400) }, 0) < 15000, "reglene godtar høyst 15 sekunder fram");
});
