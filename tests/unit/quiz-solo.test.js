// Solo (v7.68): rettingen, rundene, det som lagres i nettleseren, og lista over
// åpne quizer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nyRunde, nr, ferdig, poeng, sporsmalNaa, maateFor, harKlokke, erRett, svarPaa, settDom, videre } from "../../js/quiz/solo-modell.js";
import { tomSolo, normaliserSolo, harSolo, settSolo, medResultat, sisteResultat, soloTilKopi, flettSolo } from "../../js/quiz/solo-resultat.js";
import { lesQuiz, soloSporsmal, apenPost, sistBruktStengt } from "../../js/quiz/quiz-modell.js";
import { settApneQuizer, apneQuizer, finnApen, apneQuizerPaa, lagredeApne, APNE_HENDELSE } from "../../js/quiz/apne-quizer.js";
import { erPrivatStopp } from "../../js/visning/private-stopp.js";
import { SKJUL_I_STUDENTVISNING } from "../../js/felles/feature-flags.js";
import { kopiTekst, lesKopi } from "../../js/egne/egne-kopi.js";
import { tomt } from "../../js/egne/egne-modell.js";

const uendret = () => 0.999999;
const QUIZ = {
  ...lesQuiz({ subject: "Prøve", questions: [
    { type: "single", question: "Hvem spilte elektrisk deltablues?", answers: ["Muddy Waters", "Robert Johnson", "Bessie Smith", "Son House"], solutions: [0], historieapp: { godta: "McKinley Morganfield; Waters" } },
    { type: "multi", question: "Hvem spilte gitar?", answers: ["a", "b", "c", "d"], solutions: [0, 2] },
    { type: "estimation", question: "Når?", answers: [], solutions: [1954], options: { min: 1930, max: 1970, step: 1, margin: 2 } },
    { type: "single", question: "Hvem av disse var først?", answers: ["En", "To"], solutions: [1] },
    { type: "single", question: "Bessie Smith sang blues.", answers: ["Sant", "Usant"], solutions: [0] },
  ] }), id: "qprove1",
};
QUIZ.sporsmal.forEach((q) => { q.sjekket = true; });
const S = QUIZ.sporsmal;
const runde = (mer) => nyRunde(QUIZ, S, { tilfeldig: uendret, naa: 1000, ...mer });

test("rettingen: små skrivefeil godtas i ord, aldri i tall, og aldri et galt alternativ", () => {
  const [q, , aar] = S;
  for (const ok of ["Muddy Waters", "muddy waters", "Mudy Waters", "Muddy Watters", "waters", "McKinley Morganfield"]) assert.ok(erRett(q, ok), ok);
  for (const feil of ["", " ", "Robert Johnson", "Muddy", "Miles Davis"]) assert.ok(!erRett(q, feil), feil);
  assert.ok(erRett({ type: "single", answers: ["The Beatles", "Kinks"], solutions: [0] }, "beatles"));
  assert.ok(!erRett({ type: "single", answers: ["1954", "1956"], solutions: [0] }, "1955"));
  assert.ok(!erRett({ type: "single", answers: ["Cream", "Creem"], solutions: [0] }, "Creem"), "ligner fasiten, men er et av de gale");
  for (const ok of ["1954", "1952", "1 956", "1954,0"]) assert.ok(erRett(aar, ok), ok);
  for (const feil of ["1951", "", "femtifire"]) assert.ok(!erRett(aar, feil), feil);
});

test("måten: spørsmål som ikke kan stilles slik, stilles med alternativene", () => {
  const maater = (maate) => S.map((q) => maateFor(runde({ maate }), q));
  assert.deepEqual(maater("valg"), ["valg", "flere", "tall", "valg", "valg"]);
  assert.deepEqual(maater("skriv"), ["skriv", "flere", "tall", "valg", "valg"]);
  assert.deepEqual(maater("skjult"), ["skjult", "flere", "skjult", "valg", "valg"]);
  assert.ok(harKlokke(runde({ klokke: 30 }), S[0]) && !harKlokke(runde(), S[0]));
  assert.ok(!harKlokke(runde({ klokke: 30 }), { media: { type: "audio" } }), "lyden må få spilles ferdig");
});

test("runden: svar, egen dom, videre og resultat", () => {
  let r = runde();
  assert.equal(videre(r), r, "kan ikke gå videre uten svar");
  r = svarPaa(r, { valg: [0] });
  assert.deepEqual(r.naa, { gitt: "Muddy Waters", valg: [0], ok: true });
  assert.equal(svarPaa(r, { valg: [1] }), r, "ett svar per spørsmål");
  r = videre(r);
  r = svarPaa(r, { valg: [2] });
  assert.equal(r.naa.ok, false, "alle de riktige må med");
  r = videre(r);
  r = svarPaa(r, { tekst: "1949" });
  assert.equal(r.naa.ok, false);
  r = videre(settDom(r, true));
  r = videre(svarPaa(r, {}));   // tiden gikk ut
  assert.deepEqual(r.svar.at(-1), { gitt: "", ok: false });
  assert.ok(!ferdig(r) && nr(r) === 4);
  r = videre(svarPaa(r, { valg: [0] }));
  assert.ok(ferdig(r) && poeng(r) === 3 && sporsmalNaa(r) === null);
  const skjult = svarPaa(runde({ maate: "skjult" }));
  assert.equal(skjult.naa.ok, null);
  assert.equal(videre(skjult), skjult, "studenten må si om det var riktig");
  assert.equal(poeng(videre(settDom(skjult, true))), 1);
});

test("lagringen: ugyldige ting renses, og bare de nyeste rundene beholder spørsmålene", () => {
  assert.deepEqual(normaliserSolo(null), tomSolo());
  assert.deepEqual(normaliserSolo({ maate: "x", klokke: 7, quizer: { "../x": {}, qabcde1: { runder: [{ tid: 1, p: 5, av: 4 }, { tid: 2, p: 3, av: 4 }] } } }).quizer, { qabcde1: { runder: [{ tid: 2, p: 3, av: 4 }] } });
  let d = tomSolo();
  for (let i = 0; i < 15; i++) d = settSolo(d, `qrunde${i}`, { runde: { ...runde(), tid: 1000 + i } });
  assert.equal(Object.values(d.quizer).filter((q) => q.runde).length, 12);
  assert.ok(!d.quizer.qrunde0 && d.quizer.qrunde14);
  d = medResultat(d, "qrunde14", { tid: 5000, p: 3, av: 5 }, runde());
  assert.deepEqual(sisteResultat(d, "qrunde14"), { tid: 5000, p: 3, av: 5 });
});

test("kopien har resultatene, ikke spørsmålene, og flettes uten dobbelt", () => {
  const d = medResultat(tomSolo(), "qprove1", { tid: 5000, p: 3, av: 5 }, runde());
  const t = kopiTekst(tomt(), { quiz: d });
  assert.ok(!t.includes("Muddy"));
  const k = lesKopi(t).quiz;
  assert.ok(harSolo(k));
  assert.deepEqual(soloTilKopi(d).quizer.qprove1, { runder: [{ tid: 5000, p: 3, av: 5 }] });
  assert.equal(flettSolo(d, k).nye, 0);
  assert.equal(flettSolo(tomSolo(), k).nye, 1);
  assert.ok(lesKopi(kopiTekst(tomt(), { quiz: tomSolo() })).feil);
});

test("studentene får bare sjekkede spørsmål uten egne filer", () => {
  const q = { ...QUIZ, sporsmal: [
    S[0], { ...S[1], sjekket: false }, { ...S[2], media: { type: "image", url: "/media/a.png" } },
    { ...S[3], media: { type: "video", url: "https://x.no/a.mp4" } }, { ...S[4], media: { type: "video", url: "https://youtu.be/6CSiU0j_lFA" } },
  ] };
  assert.deepEqual(soloSporsmal(q).map((x) => x.id), [S[0].id, S[4].id]);
  assert.equal(soloSporsmal(q, { alle: true }).length, 3);
  assert.equal(apenPost(q).antall, 2);
});

test("lista over åpne quizer er tom til bryteren er på, og styrer stoppene i en delt time", () => {
  settApneQuizer({ quizer: { qaaaaa1: { tittel: "B", sted: "blues", antall: 3 }, qaaaaa2: { tittel: "A", sted: "blues", antall: 2 }, qtomme1: { tittel: "C", antall: 0 }, "x y": { antall: 1 } } });
  assert.equal(SKJUL_I_STUDENTVISNING.quiz, true, "skjult fra start");
  assert.deepEqual([apneQuizer().length, finnApen("qaaaaa1"), lagredeApne().length], [0, null, 2]);
  assert.ok(erPrivatStopp("quiz:qaaaaa1"));
  SKJUL_I_STUDENTVISNING.quiz = false;
  assert.deepEqual(apneQuizerPaa("blues").map((p) => p.tittel), ["A", "B"]);
  assert.ok(!erPrivatStopp("quiz:qaaaaa1") && erPrivatStopp("quiz:qukjent"));
  settApneQuizer(undefined);
  assert.equal(apneQuizer().length, 0);
  SKJUL_I_STUDENTVISNING.quiz = true;
});

test("quizene fra den siste timen: bare de som er klare og ikke åpnet", () => {
  const p = (id, brukt, mer = {}) => ({ id, brukt, antall: 3, sjekket: 3, apen: false, ...mer });
  const r = sistBruktStengt([p("a", "2027-01-14"), p("b", "2027-01-14", { apen: true }), p("c", "2027-01-14", { sjekket: 1 }), p("d", "2027-01-07"), p("e", "")]);
  assert.deepEqual([r.dato, r.poster.map((x) => x.id)], ["2027-01-14", ["a"]]);
  assert.deepEqual(sistBruktStengt([p("e", "")]).poster, []);
});

test("lagret runde: er noe i den ødelagt, tas quizen på nytt, men resultatene står", () => {
  const q = { type: "single", question: "Hvem?", answers: ["A", "B"], solutions: [0] };
  const med = (runde) => normaliserSolo({ quizer: { qabcdef: { runder: [{ tid: 1, p: 1, av: 2 }], runde } } }).quizer.qabcdef;
  const hel = { tid: 5, maate: "valg", klokke: 0, sporsmal: [q, q], svar: [{ gitt: "A", ok: true }], naa: null };
  assert.deepEqual(med(hel).runde, hel);
  assert.ok(med({ ...hel, naa: { gitt: "A", valg: [0], ok: true } }).runde);
  for (const feil of [{ sporsmal: [q, null] }, { sporsmal: [{ question: "Uten svar" }] }, { svar: [null] }, { svar: [{}, {}, {}] }, { naa: "x" }, { naa: {} }]) {
    const r = med({ ...hel, ...feil });
    assert.equal(r.runde, undefined, JSON.stringify(feil));
    assert.equal(r.runder.length, 1);
  }
});

test("lista over åpne quizer sier fra når den er lest og når den endres, men ikke ellers", () => {
  const foer = globalThis.document;
  globalThis.document = new EventTarget();
  let n = 0;
  document.addEventListener(APNE_HENDELSE, () => { n++; });
  try {
    settApneQuizer({ quizer: { qabcdef: { tittel: "Hendelsen", antall: 3 } } });
    assert.equal(n, 1);
    settApneQuizer({ quizer: { qabcdef: { tittel: "Hendelsen", antall: 3 } } });
    assert.equal(n, 1);
    settApneQuizer({ quizer: {} });
    assert.equal(n, 2);
  } finally { globalThis.document = foer; }
});
