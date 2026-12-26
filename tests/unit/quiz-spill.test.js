// Quizen i timen (v7.66): poengreglene fra Razzia, fasene, det mobilene får se,
// og stillingen. Eksemplene merket «Razzia» er de samme som i Razzias tester
// (packages/socket/src/services/scoring/test og utils/test, 4.1.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { treffgrad, tidspoeng, rekkefolgepoeng } from "../../js/quiz/razzia-poeng.js";
import {
  nyttSpill, synlig, regnUt, tilMobilene, fordeling, antallSvart, treffPerSporsmal, medTreff, poengFor,
  lesSvar, pakkSvar, erKode, rensKode, visKode, nyKode, rensNavn, NAVN_MAKS,
} from "../../js/quiz/spill-modell.js";
import { lesQuiz } from "../../js/quiz/quiz-modell.js";
import { TEACHER_EMAILS, firebaseConfig } from "../../js/firebase-config.js";

const rot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const b = { cooldown: 5, time: 20 };
const QUIZ = {
  ...lesQuiz({
    subject: "Prøve", questions: [
      { type: "single", question: "En?", answers: ["a", "b", "c", "d"], solutions: [1], note: "Fordi b.", ...b },
      { type: "multi", question: "Flere?", answers: ["a", "b", "c", "d"], solutions: [0, 2], ...b },
      { type: "estimation", question: "År?", answers: [], solutions: [1954], options: { min: 1930, max: 1970, step: 1, margin: 4 }, ...b },
      { type: "single", question: "Sant?", answers: ["Sant", "Usant"], solutions: [0], ...b, time: -1 },
    ],
  }), id: "q1",
};
const uendret = () => 0.999999;   // stokk() lar rekkefølgen stå
const spillet = (mer) => nyttSpill(QUIZ, { kode: "123456", tilfeldig: uendret, ...mer });

test("Razzia: ett riktig svar gir alt eller ingenting", () => {
  const q = { type: "single", solutions: [1] };
  assert.equal(treffgrad(q, [1]), 1);
  assert.equal(treffgrad(q, [0]), 0);
  assert.equal(treffgrad(q, [0, 1]), 0);
});

test("Razzia: flere riktige svar i de tre måtene", () => {
  const q = (scoringMode) => ({ type: "multi", solutions: [0, 1], options: scoringMode ? { scoringMode } : {} });
  for (const [m, svar, fasit] of [
    ["strict", [0, 1], 1], ["strict", [0], 0], ["strict", [0, 1, 2], 0],
    ["balanced", [0], 0.5], ["balanced", [0, 1, 2], 0.5], ["balanced", [0, 2, 3], 0],
    ["lenient", [0, 2, 3], 0.5], ["lenient", [0, 1, 2, 3], 1],
    ["balanced", [0, 0, 0, 0], 0.5], ["lenient", [0, 0, 0, 0], 0.5],
    [undefined, [0, 2], 0], [undefined, [0], 0.5],
  ]) assert.equal(treffgrad(q(m), svar), fasit, `${m} ${svar}`);
});

test("Razzia: tallsvar etter hvor nær de er", () => {
  const q = { type: "estimation", solutions: [50], options: { margin: 10 } };
  assert.equal(treffgrad(q, [50]), 1);
  assert.equal(treffgrad(q, [60]), 0.5);
  assert.equal(treffgrad(q, [61]), 0);
  assert.equal(treffgrad(q, []), 0);
  assert.equal(treffgrad({ ...q, options: { margin: 0 } }, [50]), 1);
});

test("Razzia: poeng for fart og for rekkefølge", () => {
  assert.equal(tidspoeng(0, 10, 2000), 2000);
  assert.equal(tidspoeng(5, 10, 2000), 1000);
  assert.equal(tidspoeng(15, 10, 2000), 0);
  assert.deepEqual([0, 1, 2].map((i) => rekkefolgepoeng(i, 3)), [1000, 750, 500]);
  assert.equal(rekkefolgepoeng(0, 1, 200), 200);
});

test("fasiten er ikke med til mobilene før tiden er ute", () => {
  const s = spillet();
  for (const fase of ["lobby", "spm", "slutt"]) {
    for (let nr = 0; nr < QUIZ.sporsmal.length; nr++) {
      Object.assign(s, { fase, nr, start: [1, 1, 1, 1] });
      const t = JSON.stringify(synlig(s));
      assert.doesNotMatch(t, /fasit|solutions|Fordi b|margin/, `${fase} ${nr}`);
      if (nr === 2) assert.doesNotMatch(t, /1954/);
    }
  }
  Object.assign(s, { fase: "fasit", nr: 0 });
  assert.deepEqual(synlig(s).fasit, [1]);
  assert.equal(synlig(s).note, "Fordi b.");
});

test("det mobilene får, har det de trenger, og ingen felt uten verdi", () => {
  const s = spillet();
  Object.assign(s, { fase: "spm", nr: 2, start: [0, 0, 5000], slutt: 25000 });
  assert.deepEqual(synlig(s), { fase: "spm", tittel: "Prøve", antall: 4, stengt: false, n: "q2", nr: 2, type: "estimation", q: "År?", svar: [], start: 5000, slutt: 25000, min: 1930, max: 1970, steg: 1, enhet: "" });
  s.sporsmal[2].media = { type: "image", url: "https://example.org/x.jpg" };
  assert.equal(synlig(s).bilde, "https://example.org/x.jpg");
  s.sporsmal[2].media.url = "/media/x.jpg";
  assert.equal(synlig(s).bilde, undefined, "en fil på lærerens maskin kan ikke mobilen hente");
});

test("svarene stokkes når spillet lages, og fasiten følger med", () => {
  for (let i = 0; i < 20; i++) {
    const s = nyttSpill(QUIZ, { stokkSporsmal: true });
    const q = s.sporsmal.find((x) => x.question === "En?");
    assert.equal(q.answers[q.solutions[0]], "b");
    assert.deepEqual(s.sporsmal.find((x) => x.question === "Sant?").answers, ["Sant", "Usant"]);
  }
});

const SPILLERE = { a: { n: "Kari", t: 1 }, o: { n: "Ola", t: 2 }, p: { n: "Per", t: 3 } };

test("stillingen: poeng, plass, rekke og delt plass", () => {
  const s = spillet();
  Object.assign(s, { fase: "fasit", nr: 1, start: [10000, 40000] });
  const svar = {
    q0: { a: { v: "1", t: 10000 }, o: { v: "1", t: 20000 }, p: { v: "0", t: 11000 } },
    q1: { a: { v: "0,2", t: 50000 }, o: { v: "0", t: 40000 } },
  };
  const r = regnUt(s, SPILLERE, svar);
  assert.deepEqual(r.map((x) => [x.navn, x.poeng, x.plass, x.rekke]), [["Kari", 1500, 1, 2], ["Ola", 1000, 2, 2], ["Per", 0, 3, 0]]);
  assert.deepEqual(r[2].sist, { svart: false, riktig: false, poeng: 0 });
  assert.deepEqual(tilMobilene(r).a, { p: 1500, pl: 1, av: 3, r: 1, d: 500, rk: 2 });
  assert.equal(tilMobilene(r).p.r, -1);
  const lik = regnUt(s, SPILLERE, { q0: { a: { v: "1", t: 10000 }, o: { v: "1", t: 10000 } } }, 0);
  assert.deepEqual(lik.map((x) => x.plass), [1, 1, 3]);
});

test("uten poeng for fart gir alle riktige svar like mye", () => {
  const s = spillet({ fart: false });
  s.start = [0];
  assert.equal(poengFor(s, 0, { q0: { a: { v: "1", t: 19000 } } }, 3).a.poeng, 1000);
});

test("uten tidsgrense teller rekkefølgen", () => {
  const s = spillet();
  Object.assign(s, { nr: 3, start: [0, 0, 0, 1000] });
  const p = poengFor(s, 3, { q3: { a: { v: "0", t: 90000 }, o: { v: "0", t: 2000 }, p: { v: "0", t: 95000 } } }, 3);
  assert.deepEqual([p.o.poeng, p.a.poeng, p.p.poeng], [1000, 750, 500]);
});

test("Razzia: egen pott og trekk for feil, men aldri under null", () => {
  const s = spillet();
  Object.assign(s.sporsmal[0], { maxPoints: 2000, penalty: 300 });
  s.start = [0];
  const p = poengFor(s, 0, { q0: { a: { v: "1", t: 10000 }, o: { v: "2", t: 0 } } }, 2);
  assert.deepEqual([p.a.poeng, p.o.poeng], [1000, -300]);
  assert.equal(regnUt(s, SPILLERE, { q0: { o: { v: "2", t: 0 } } }, 0).find((x) => x.id === "o").poeng, 0);
});

test("fordelingen, hvor mange som har svart, og tallene som lagres på quizen", () => {
  const s = spillet();
  Object.assign(s, { nr: 0, start: [0, 0, 0] });
  const svar = { q0: { a: { v: "1", t: 1 }, o: { v: "0", t: 1 }, borte: { v: "1", t: 1 } }, q2: { a: { v: "1960", t: 1 }, o: { v: "1950", t: 2 } } };
  assert.deepEqual(fordeling(s, 0, svar), { svart: 3, antall: [1, 2, 0, 0] });
  assert.deepEqual(fordeling(s, 2, svar), { svart: 2, tall: [1950, 1960] });
  assert.equal(antallSvart(s, SPILLERE, svar), 2, "den som er tatt bort, telles ikke");
  const t = treffPerSporsmal(s, svar);
  assert.deepEqual(t.map((x) => [x.riktig, x.svar]), [[2, 3]], "bare spørsmålene som er stilt");
  const q = medTreff({ ...QUIZ, sporsmal: QUIZ.sporsmal.map((x, i) => (i ? x : { ...x, treff: { riktig: 1, svar: 10 } })) }, t, "2026-12-26");
  assert.deepEqual(q.sporsmal[0].treff, { riktig: 3, svar: 13 });
  assert.equal(q.sporsmal[1].treff, undefined);
  assert.equal(q.brukt, "2026-12-26");
});

test("svarene pakkes og leses, og tull blir tomt", () => {
  const [en, , aar] = QUIZ.sporsmal;
  assert.equal(pakkSvar([0, 3]), "0,3");
  assert.deepEqual(lesSvar(en, "0,3"), [0, 3]);
  assert.deepEqual(lesSvar(en, "9"), []);
  assert.deepEqual(lesSvar(en, "x"), []);
  assert.deepEqual(lesSvar(aar, "1954.5"), [1954.5]);
  assert.deepEqual(lesSvar(aar, undefined), []);
});

test("koden og kallenavnet", () => {
  for (let i = 0; i < 50; i++) assert.ok(erKode(nyKode()));
  assert.equal(nyKode(() => 0), "100000");
  assert.equal(nyKode(() => 0.9999999), "999999");
  assert.ok(!erKode("012345") && !erKode("12345") && !erKode(null));
  assert.equal(rensKode(" 123 456 7"), "123456");
  assert.equal(visKode("123456"), "123 456");
  assert.equal(rensNavn("  Kari \n Nordmann "), "Kari Nordmann");
  assert.equal([...rensNavn("æ".repeat(50))].length, NAVN_MAKS);
  assert.equal(rensNavn("\u202e\u200b"), "");
});

test("reglene: læreren er den samme som i appen, og fristen er den samme", () => {
  const regler = readFileSync(join(rot, "database.rules.json"), "utf8");
  for (const e of TEACHER_EMAILS) assert.ok(regler.includes(`'${e}'`));
  assert.match(regler, /slutt'\)\.val\(\) \+ 1500\)/, "SLINGRING i spill-modell.js");
  assert.match(firebaseConfig.databaseURL, /^https:\/\/musikkhistorie-fb43d-default-rtdb\.europe-west1\.firebasedatabase\.app$/);
});

test("Realtime Database lastes bare av spillet, og mobilsiden laster ikke pensum", () => {
  const filer = [];
  (function gaa(m) { for (const n of readdirSync(m)) { const s = join(m, n); if (statSync(s).isDirectory()) gaa(s); else if (n.endsWith(".js")) filer.push(s); } })(join(rot, "js"));
  const les = (f) => readFileSync(f, "utf8");
  const statisk = (kilde) => [...kilde.matchAll(/^(?:import|export)\s[^;]*?from\s+"(\.[^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(filer.filter((f) => les(f).includes("firebase-database.js")).map((f) => relative(rot, f)), ["js/quiz/spill-lager.js"]);
  for (const f of filer) if (statisk(les(f)).some((i) => i.endsWith("/spill-lager.js"))) assert.match(relative(rot, f), /^js\/quiz\/(quiz-spill|quiz-spiller|duell)\.js$/);
  for (const f of filer) if (statisk(les(f)).some((i) => /\/quiz-spill(er)?\.js$/.test(i))) assert.fail(`${relative(rot, f)} laster spillvinduet ved sidelast`);
  // Alt quiz.html drar inn.
  const sett = new Set();
  (function folg(f) { if (sett.has(f)) return; sett.add(f); for (const i of statisk(les(f))) folg(join(dirname(f), i)); })(join(rot, "js/quiz/quiz-spiller.js"));
  const navn = [...sett].map((f) => relative(rot, f));
  assert.ok(!navn.some((n) => /store\.js|genre|egne\//.test(n)), navn.join(", "));
  assert.ok(navn.length <= 10, `${navn.length} moduler på mobilen`);
  assert.doesNotMatch(readFileSync(join(rot, "quiz.html"), "utf8"), /gate\.js"/);
});

// ---------------------------------------------------------------------------
//  v7.67: stoppet i kjøreplanen, bildene og lyden
// ---------------------------------------------------------------------------

test("YouTube-spørsmålet venter på læreren, og mobilene får ikke svarene ennå", () => {
  const s = spillet();
  s.sporsmal[0].media = { type: "video", url: "https://youtu.be/6CSiU0j_lFA" };
  Object.assign(s, { fase: "medie", nr: 0 });
  assert.deepEqual(synlig(s), { fase: "medie", tittel: "Prøve", antall: 4, stengt: false, n: "q0", nr: 0, type: "single", q: "En?", medie: "video" });
  s.sporsmal[0].media = { type: "audio", url: "/media/x.mp3" };
  Object.assign(s, { fase: "spm", start: [1] });
  assert.equal(synlig(s).medie, "lyd");
  assert.equal(synlig(s).bilde, undefined);
  s.sporsmal[0].media = { type: "image", url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Muddy.jpg" };
  assert.match(synlig(s).bilde, /thumb\/a\/ab\/Muddy\.jpg\/960px-/, "mobilene henter et lite bilde");
  assert.equal(synlig(s).medie, undefined);
});

test("filene på maskinen: navnet, det som mangler, og det som ikke kan vises", async () => {
  const { filNavn, manglendeFiler, lokaleFiler, kanIkkeVises, medieAdresse, erYoutube, leggTilFiler } = await import("../../js/quiz/quiz-medier.js");
  const { mediaFra } = await import("../../js/quiz/quiz-modell.js");
  assert.deepEqual(mediaFra("bilde.jpg"), { type: "image", url: "/media/bilde.jpg" });
  assert.deepEqual(mediaFra("låt.mp3"), { type: "audio", url: "/media/låt.mp3" });
  assert.deepEqual(mediaFra("https://youtu.be/6CSiU0j_lFA"), { type: "video", url: "https://youtu.be/6CSiU0j_lFA" });
  assert.equal(mediaFra("  "), null);
  assert.equal(filNavn({ url: "/media/Bl%C3%A5%20time.jpg" }), "Blå time.jpg");
  assert.equal(filNavn({ url: "/media/100%.jpg" }), "100%.jpg");
  const q = [{ media: mediaFra("a.jpg") }, { media: mediaFra("å.mp3") }, { media: mediaFra("https://example.org/b.jpg") }, { media: mediaFra("film.mp4") }, { media: mediaFra("https://youtu.be/6CSiU0j_lFA") }, {}];
  assert.equal(lokaleFiler(q).length, 2);
  assert.deepEqual(manglendeFiler(q), ["a.jpg", "å.mp3"]);
  assert.equal(medieAdresse(q[0].media), "");
  leggTilFiler([new File(["x"], "A.jpg"), new File(["x"], "å.mp3")]);   // å som to tegn, slik macOS skriver det
  assert.deepEqual(manglendeFiler(q), []);
  assert.match(medieAdresse(q[0].media), /^blob:/);
  assert.equal(kanIkkeVises(q).length, 1);
  assert.ok(erYoutube(q[4].media) && !erYoutube(q[3].media));
});

test("quizen er et stopp bare læreren ser, og et treff i lærerens søk", async () => {
  const { erPrivatStopp } = await import("../../js/visning/private-stopp.js");
  const { byggIndeks, sok } = await import("../../js/felles/search.js");
  const { stoppEtikett } = await import("../../js/visning/stopp-etikett.js");
  const { settQuizer } = await import("../../js/quiz/quiz-liste.js");
  const { dekningsNokkel } = await import("../../js/visning/gjennomgang-modell.js");
  assert.ok(erPrivatStopp("quiz:qabc123") && erPrivatStopp("slide:sabc123"));
  assert.ok(!erPrivatStopp("artist:quiz") && !erPrivatStopp("quiz:") && !erPrivatStopp(null));
  assert.equal(dekningsNokkel("quiz:qabc123"), "quiz:qabc123");
  const post = { id: "qabc123", tittel: "Swingens konger", sjangernavn: "Swing", oppdatert: "x" };
  const treff = sok(byggIndeks({ quizer: [post] }, { erLærer: true }), "swingens").grupper.flatMap((g) => g.treff);
  assert.deepEqual(treff[0].apne, { hva: "quiz", id: "qabc123" });
  assert.equal(sok(byggIndeks({}, {}), "swingens").grupper.length, 0);
  assert.equal(stoppEtikett({ vis: "quiz:qabc123" }).tekst, "Quiz");
  settQuizer({ liste: [post], lastet: true });
  assert.equal(stoppEtikett({ vis: "quiz:qabc123" }).tekst, "Quiz: Swingens konger");
  assert.ok(stoppEtikett({ vis: "quiz:qborte1" }).feil);
  settQuizer({});
});
