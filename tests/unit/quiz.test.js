// ============================================================================
//  QUIZ — formatet, kontrollen, eksporten og oppdragene (v7.65)
// ============================================================================
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLANDET, finnJson, finnQuizer, lesQuiz, kontroller, finnSted, stedNavn, finnesSted, erLokalMedie, kanSkrives, kanSkjules, kanSolo,
  lengdenRoper, oversiktPost, lesOversikt, grupper, utenQuiz, erKlar, tilDok, fraDok, tilRazzia, tilKopi, stokkSvar, filnavn, nyQuizId, erQuizId, nokkel,
} from "../../js/quiz/quiz-modell.js";
import { lagOppdrag, lagKontroll, lesKontroll, kontrollTekst } from "../../js/quiz/quiz-oppdrag.js";

const TRE = {
  noder: [
    { id: "wo", l: "Work songs", f: "Work songs", g: null },
    { id: "blues", l: "Blues", f: "Blues", g: "Blues" },
    { id: "delta", l: "Delta blues", f: "Delta blues", g: "Blues" },
    { id: "swing", l: "Swing", f: "Swing", g: "Jazz" },
  ],
  metaer: ["Blues", "Jazz"],
};
const sp = (mer = {}) => ({ type: "single", question: "Hvem ledet orkesteret?", answers: ["Goodman", "Basie", "Ellington", "Shaw"], solutions: [1], cooldown: 5, time: 20, note: "Derfor.", ...mer });
const fil = (mer = {}, questions = [sp()]) => ({ gameMode: "quiz", subject: "Swing 1", questions, ...mer });

test("JSON finnes også når KI-en har skrevet rundt den", () => {
  const q = fil();
  assert.deepEqual(finnJson(JSON.stringify(q)), q);
  assert.deepEqual(finnJson(`Her er quizen:\n\`\`\`json\n${JSON.stringify(q, null, 2)}\n\`\`\`\nLykke til!`), q);
  assert.deepEqual(finnJson(`Klar. ${JSON.stringify(q)} Si fra hvis du vil ha flere.`), q);
  assert.deepEqual(finnJson(`Svar: ${JSON.stringify([q])}`), [q]);
  assert.equal(finnJson("Dette er ikke JSON"), null);
  assert.equal(finnJson(""), null);
});

test("én quiz, en liste og samlefila gir de samme quizene", () => {
  const a = fil(), b = fil({ subject: "Swing 2" });
  assert.equal(finnQuizer(a).length, 1);
  assert.equal(finnQuizer([a, b]).length, 2);
  assert.equal(finnQuizer({ quizer: [a, b, { tull: 1 }] }).length, 2);
  assert.equal(finnQuizer({ artists: [] }).length, 0);
  assert.equal(finnQuizer(null).length, 0);
});

test("de gamle filene fra Razzia leses: uten type, med ett tall som fasit og bilde", () => {
  const q = lesQuiz({ subject: "Gammel", questions: [{ question: "Bra?", answers: ["Nei", "Ja"], solutions: 1, image: "https://x.no/a.jpg", cooldown: 5, time: 15 }] });
  assert.equal(q.sporsmal[0].type, "single");
  assert.deepEqual(q.sporsmal[0].solutions, [1]);
  assert.deepEqual(q.sporsmal[0].media, { type: "image", url: "https://x.no/a.jpg" });
  assert.deepEqual(kontroller(q).feil, []);
});

test("spørsmålet får kortet, skrivemåtene og enheten fra feltet historieapp", () => {
  const q = lesQuiz(fil({ historieapp: { format: 1, sted: "swing", sjanger: "Swing", niva: "middels" } },
    [sp({ historieapp: { kort: "artist:abc", godta: "Count Basie" } }), { type: "estimation", question: "Når?", answers: [], solutions: [1938], cooldown: 5, time: 20, options: { min: 1900, max: 1960 }, historieapp: { enhet: "år" } }]));
  assert.equal(q.sted, "swing");
  assert.equal(q.niva, "middels");
  assert.equal(q.sporsmal[0].kort, "artist:abc");
  assert.equal(q.sporsmal[0].godta, "Count Basie");
  assert.equal(q.sporsmal[1].enhet, "år");
  assert.deepEqual(q.sporsmal[1].options, { inputMode: "slider", min: 1900, max: 1960, step: 1, margin: 0 });
  assert.deepEqual(q.sporsmal.map((s) => s.id), ["s1", "s2"]);
});

test("feilene stopper quizen, og sier hvilket spørsmål det gjelder", () => {
  const f = (q) => kontroller(lesQuiz(q)).feil.map((x) => x.tekst);
  assert.deepEqual(f(fil()), []);
  assert.deepEqual(f(fil({ subject: "" })), ["Quizen mangler tittel."]);
  assert.deepEqual(f(fil({}, [])), ["Quizen har ingen spørsmål."]);
  assert.deepEqual(f(fil({}, [sp(), sp({ question: "To?", solutions: [] })])), ["Spørsmål 2 mangler fasit."]);
  assert.deepEqual(f(fil({}, [sp({ solutions: [7] })])), ["Spørsmål 1 har en fasit som ikke peker på et av svarene."]);
  assert.deepEqual(f(fil({}, [sp({ answers: ["a", "b", "c", "d", "e"] })])), ["Spørsmål 1 har flere enn 4 svar."]);
  assert.deepEqual(f(fil({}, [sp({ answers: ["a"], solutions: [0] })])), ["Spørsmål 1 har for få svar."]);
  assert.deepEqual(f(fil({}, [sp({ answers: ["a", ""], solutions: [0] })])), ["Spørsmål 1 har et tomt svar."]);
  assert.deepEqual(f(fil({}, [{ type: "estimation", question: "Når?", solutions: [2000], options: { min: 1900, max: 1950 } }])), ["Spørsmål 1 fasiten 2000 ligger utenfor 1900 til 1950."]);
  assert.deepEqual(f(fil({}, [{ type: "estimation", question: "Når?", solutions: [1920] }])), ["Spørsmål 1 mangler minste og største tall."]);
  assert.deepEqual(f(fil({ gameMode: "survey" })), ["Dette er en undersøkelse, ikke en quiz."]);
});

test("advarslene stopper ikke", () => {
  const a = (q, ctx) => { const k = kontroller(lesQuiz(q), ctx); assert.deepEqual(k.feil, []); return k.advarsler.map((x) => x.tekst); };
  assert.deepEqual(a(fil()), []);
  assert.deepEqual(a(fil({}, [sp({ note: "" })])), ["Spørsmål 1 mangler forklaring."]);
  assert.deepEqual(a(fil({}, [sp({ historieapp: { kort: "artist:borte" } })]), { kortFinnes: () => false }), ["Spørsmål 1 peker på et kort som ikke finnes."]);
  assert.deepEqual(a(fil(), { finnesFra: new Map([[nokkel("hvem ledet orkesteret"), "Swing 0"]]) }), ["Spørsmål 1 finnes alt i «Swing 0»."]);
  assert.deepEqual(a(fil({}, [sp(), sp()])), ["Spørsmål 2 er likt spørsmål 1."]);
  assert.deepEqual(a(fil({}, [sp({ question: "Hvilken av disse ledet orkesteret?" })])), ["Spørsmål 1 kan ikke besvares uten å se alternativene."]);
  assert.deepEqual(a(fil({}, [sp({ media: { type: "audio", url: "/media/x.mp3" } })])), ["Spørsmål 1 bruker en fil som ikke ligger på nett."]);
  assert.deepEqual(a(fil({}, [sp({ question: Array(26).fill("ord").join(" ") })])), ["Spørsmål 1 har over 25 ord."]);
  assert.deepEqual(a(fil({}, [sp({ answers: ["a", "A", "c", "d"] })])), ["Spørsmål 1 har to like svar."]);
});

test("det sies fra når lengden røper svaret", () => {
  const lang = Array.from({ length: 6 }, (_, i) => sp({ question: `Nr ${i}?`, answers: ["kort", "et mye lengre riktig svar", "kort2", "kort3"] }));
  assert.equal(lengdenRoper(lesQuiz(fil({}, lang)).sporsmal), true);
  assert.equal(lengdenRoper(lesQuiz(fil({}, lang.slice(0, 4))).sporsmal), false, "for få til å si noe");
  assert.equal(lengdenRoper(lesQuiz(fil({}, lang.map((q, i) => (i % 2 ? q : sp({ question: `N${i}?` }))))).sporsmal), false);
});

test("hvilke former et spørsmål passer til", () => {
  const q = (mer) => lesQuiz(fil({}, [sp(mer)])).sporsmal[0];
  assert.equal(kanSkrives(q({})), true);
  assert.equal(kanSkrives(q({ answers: ["Sant", "Usant"], solutions: [0] })), false);
  assert.equal(kanSkjules(q({ answers: ["Sant", "Usant"], solutions: [0] })), true);
  assert.equal(kanSkrives(q({ answers: ["et svar på mer enn fem ord", "b"], solutions: [0] })), false);
  assert.equal(kanSkjules(q({ question: "Hvem blant disse var først?" })), false);
  assert.equal(kanSolo(q({ media: { url: "https://x.no/a.jpg" } })), true);
  assert.equal(kanSolo(q({ media: { url: "/media/a.jpg" } })), false);
  assert.equal(erLokalMedie(null), false);
});

test("stedet: id-en går foran navnet, og en metasjanger og blandet har egne id-er", () => {
  assert.equal(finnSted({ sted: "swing", sjangernavn: "noe annet" }, TRE), "swing");
  assert.equal(finnSted({ sted: "borte", sjangernavn: "swing" }, TRE), "swing");
  assert.equal(finnSted({ sted: "", sjangernavn: "Jazz" }, TRE), "meta:Jazz");
  assert.equal(finnSted({ sted: "", sjangernavn: "Blues" }, TRE), "blues", "sjangeren går foran metasjangeren med samme navn");
  assert.equal(finnSted({ sted: "meta:Blues", sjangernavn: "Blues" }, TRE), "meta:Blues");
  assert.equal(finnSted({ sted: "", sjangernavn: "Blandet" }, TRE), BLANDET);
  assert.equal(finnSted({ sted: "", sjangernavn: "Ukjent" }, TRE), "");
  assert.equal(finnesSted("", TRE), false);
  assert.equal(stedNavn("meta:Jazz", TRE), "Hele Jazz");
  assert.equal(stedNavn("borte", TRE, "Gammelt navn"), "Gammelt navn");
});

const post = (id, sted, mer = {}) => ({ id, tittel: id, sted, antall: 10, sjekket: 0, solo: 10, apen: false, brukt: "", ...mer });

test("lista: hver sjanger har en rad, blandede står øverst, og ingen quiz forsvinner", () => {
  const p = [post("qa", "swing"), post("qb", "blandet"), post("qc", "slettet-sjanger"), post("qd", "meta:Jazz"), post("qe", "wo")];
  const g = grupper(p, TRE);
  assert.deepEqual(g.map((x) => x.navn), ["Blandede", "Blues", "Jazz", "Røtter", "Uten sjanger"]);
  assert.deepEqual(g[1].rader.map((r) => [r.navn, r.quizer.length]), [["Blues", 0], ["Delta blues", 0]]);
  assert.deepEqual(g[2].rader.map((r) => [r.navn, r.quizer.length]), [["Hele Jazz", 1], ["Swing", 1]]);
  assert.equal(g.flatMap((x) => x.rader).flatMap((r) => r.quizer).length, p.length);
  assert.deepEqual(utenQuiz(p, TRE).map((n) => n.id), ["blues", "delta"]);
});

test("lista: filtrene og søket", () => {
  const p = [post("qa", "swing", { sjekket: 10 }), post("qb", "swing", { sjekket: 4 }), post("qc", "delta", { sjekket: 10, brukt: "2026-12-01" })];
  const id = (v) => grupper(p, TRE, v).flatMap((g) => g.rader).flatMap((r) => r.quizer).map((q) => q.id);
  assert.deepEqual(id({ filter: "klare" }), ["qc", "qa"]);
  assert.deepEqual(id({ filter: "usjekket" }), ["qb"]);
  assert.deepEqual(id({ filter: "ubrukt" }), ["qa"]);
  assert.deepEqual(id({ treff: new Set(["qb"]) }), ["qb"]);
  assert.deepEqual(grupper(p, TRE, { filter: "uten" }).flatMap((g) => g.rader).map((r) => r.navn), ["Blues"]);
  assert.deepEqual(grupper(p, TRE, { treff: new Set() }), []);
});

test("oversikten har det lista trenger, og tåler rot", () => {
  const q = { ...lesQuiz(fil({ historieapp: { sted: "swing" } })), id: "qabcdef", laget: "2026-12-26" };
  q.sporsmal[0].sjekket = true;
  const p = oversiktPost(q);
  assert.deepEqual([p.tittel, p.sted, p.antall, p.sjekket, p.solo, p.apen], ["Swing 1", "swing", 1, 1, 1, false]);
  const ut = lesOversikt({ quizer: { qabcdef: p, "ikke/id": p, qbbbbbb: null, qcccccc: {} } });
  assert.deepEqual(ut.map((x) => x.id), ["qcccccc", "qabcdef"]);
  assert.equal(erKlar(ut[1]), true);
  assert.equal(erKlar(ut[0]), false);
  assert.deepEqual(lesOversikt(null), []);
});

test("dokumentet og sikkerhetskopien gir den samme quizen tilbake", () => {
  const q = { ...lesQuiz(fil({ historieapp: { sted: "swing", sjanger: "Swing", niva: "middels" } }, [sp({ historieapp: { kort: "artist:a", godta: "x" } })])), id: nyQuizId(), apen: true, brukt: "2026-12-01", laget: "2026-11-01", oppdatert: "" };
  q.sporsmal[0].sjekket = true;
  q.sporsmal[0].treff = { riktig: 12, svar: 20 };
  delete q.undersokelse;
  assert.ok(erQuizId(q.id));
  assert.deepEqual(fraDok(q.id, tilDok(q)), q);
  const kopi = lesQuiz(JSON.parse(JSON.stringify(tilKopi(q))), { kopi: true });
  delete kopi.undersokelse;
  assert.deepEqual({ ...kopi, oppdatert: "" }, q);
  const ny = lesQuiz(tilKopi(q));
  assert.equal(ny.sporsmal[0].sjekket, undefined, "avhukingen følger bare med fra sikkerhetskopien");
  assert.equal(ny.apen, false);
  assert.equal(fraDok("qabcdef", { tull: 1 }), null);
});

test("svarene stokkes med fasiten, men sant og usant står stille", () => {
  const q = lesQuiz(fil()).sporsmal[0];
  const sett = new Set();
  for (let i = 0; i < 60; i++) { const s = stokkSvar(q); assert.equal(s.answers[s.solutions[0]], "Basie"); sett.add(s.solutions[0]); }
  assert.equal(sett.size, 4, "det riktige havner på alle plassene");
  const m = lesQuiz(fil({}, [sp({ type: "multi", solutions: [0, 3] })])).sporsmal[0];
  const s = stokkSvar(m);
  assert.deepEqual(s.solutions.map((i) => s.answers[i]).sort(), ["Goodman", "Shaw"]);
  const su = lesQuiz(fil({}, [sp({ answers: ["Sant", "Usant"], solutions: [0] })])).sporsmal[0];
  assert.equal(stokkSvar(su), su);
});

test("fila til Razzia har bare Razzias felt og historieapp", () => {
  const q = { ...lesQuiz(fil({ historieapp: { sted: "swing" } }, [sp({ historieapp: { kort: "artist:a" } }), sp({ question: "To?", note: "" })])), id: "qabcdef" };
  q.sporsmal[0].sjekket = true;
  q.sporsmal[0].kontroll = { dom: "ok" };
  const r = tilRazzia(q, { sjanger: "Swing" });
  assert.equal(r.gameMode, "quiz");
  assert.deepEqual(r.historieapp, { format: 1, sted: "swing", sjanger: "Swing", niva: "" });
  assert.deepEqual(Object.keys(r.questions[0]).sort(), ["answers", "cooldown", "historieapp", "note", "question", "solutions", "time", "type"]);
  assert.deepEqual(r.questions[0].historieapp, { kort: "artist:a" });
  assert.equal("note" in r.questions[1], false);
  assert.equal(filnavn(q, "Rhythm & blues"), "rhythm-blues--swing-1.json");
  assert.equal(filnavn({ tittel: "Blå øyer" }), "bla-oyer.json");
});

test("oppdraget har reglene, stoffet og formatet, og ingenting om private notater", () => {
  const t = lagOppdrag({
    sted: "swing", sjanger: "Swing", antall: 10, niva: "middels", typer: ["single", "estimation"], onsker: "Ta med Basie.", brukte: ["Hvem var «King of Swing»?"],
    stoff: { tekst: "Swing var dansemusikk.", punkter: ["Storband"], kort: [{ vis: "artist:abc", navn: "Count Basie", tekst: "Pianist." }] },
  });
  assert.match(t, /nøyaktig 10 spørsmål/);
  assert.match(t, /Swing var dansemusikk\./);
  assert.match(t, /- artist:abc \| Count Basie \| Pianist\./);
  assert.match(t, /Ta med Basie\./);
  assert.match(t, /- Hvem var «King of Swing»\?/);
  assert.match(t, /"sted":"swing"/);
  assert.match(t, /Middels:/);
  assert.doesNotMatch(t, /Sant eller usant/);
  assert.doesNotMatch(t, /[—–]/, "ingen tankestreker");
  // Eksemplet i oppdraget er selv en gyldig quiz.
  const e = lesQuiz(finnJson(t.slice(t.indexOf('{\n  "gameMode"'))));
  assert.deepEqual(kontroller(e).feil, []);
  assert.equal(e.sted, "swing");
});

test("oppdraget til flere quizer ber om samlefila", () => {
  const t = lagOppdrag({ sted: "swing", sjanger: "Swing", antall: 5, antallQuizer: 3, typer: [] });
  assert.match(t, /3 ulike quizer med nøyaktig 5 spørsmål i hver/);
  assert.match(t, /"quizer": \[/);
});

test("kontrollen viser ikke fasiten, og funnene leses tilbake", () => {
  const q = lesQuiz(fil({}, [
    sp(), sp({ question: "To?", solutions: [0] }), sp({ question: "Tre?", type: "multi", solutions: [0, 2] }), sp({ question: "Fire?" }),
    { type: "estimation", question: "Når?", solutions: [1938], options: { min: 1900, max: 1960, margin: 5 }, cooldown: 5, time: 20, note: "x" }, sp({ question: "Seks?" }),
  ]));
  const t = lagKontroll(q);
  assert.match(t, /1\. Hvem ledet orkesteret\?\n {3}A\) Goodman {2}B\) Basie/);
  assert.doesNotMatch(t, /solutions|fasit(en)? er|Derfor/i);
  const k = lesKontroll(`Her:\n[{"nr":1,"svar":"B","sikker":true},{"nr":2,"svar":"B) Basie","sikker":true,"hvorfor":"Basie ledet det."},{"nr":3,"svar":"A og C","sikker":true},{"nr":4,"svar":"b","sikker":false,"hvorfor":"Uklart."},{"nr":5,"svar":1939,"sikker":true}]`, q);
  assert.deepEqual(k.map((x) => x?.dom ?? null), ["ok", "avvik", "ok", "usikker", "avvik", null]);
  assert.equal(kontrollTekst(k[1], q.sporsmal[1]), "Kontrollen svarte «Basie», men fasiten er «Goodman». Basie ledet det.");
  assert.equal(kontrollTekst(k[3], q.sporsmal[3]), "Kontrollen svarte som fasiten, men var i tvil. Uklart.");
  assert.equal(kontrollTekst(k[0], q.sporsmal[0]), "");
  assert.equal(lesKontroll("bare prat", q), null);
  assert.equal(lesKontroll(`[{"nr":2,"svar":"Goodman","sikker":true}]`, q)[1].dom, "ok", "navnet i stedet for bokstaven");
});
