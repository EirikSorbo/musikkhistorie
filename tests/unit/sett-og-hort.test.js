// Sett og hørt (v7.62): modellen, lagringen, kopien og koblingen til siden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  tomHistorikk, normaliserHistorikk, registrerSett, settHort, erSett, erHort, settAv, tomt, harHistorikk,
  sistSett, sistHort, flettHistorikk, lagGrupper, dekning, HISTORIKK_MAKS,
} from "../../js/egne/historikk-modell.js";
import { kopiTekst, lesKopi } from "../../js/egne/egne-kopi.js";
import { tomt as tomListe, lagListe } from "../../js/egne/egne-modell.js";

const les = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");

test("sett: samme kort er ett kort uansett modus, og lytteeksempler blir aldri «sett»", () => {
  let d = registrerSett(tomHistorikk(), "tiår:1950:musikk", 1000);
  d = registrerSett(d, "tiår:1950", 2000);
  assert.deepEqual(d.sett, { "tiår:1950": 2000 }, "tiden er sist gang");
  assert.equal(erSett(d, "tiår:1950:musikk"), true);
  for (const vis of ["yt:abcdefghijk", "varmekart", "", null, "tull"]) assert.equal(registrerSett(d, vis, 1), d, String(vis));
});

test("hørt: bare lytteeksempler, av og på, og uten starttidspunktet", () => {
  const d = settHort(tomHistorikk(), "yt:abcdefghijk::30", true, 1000);
  assert.deepEqual(d.hort, { "yt:abcdefghijk": 1000 });
  assert.equal(erHort(d, "yt:abcdefghijk:PLx:90"), true);
  assert.equal(settHort(d, "yt:abcdefghijk", true, 2000), d, "alt hørt: ingenting endres");
  assert.deepEqual(settHort(d, "yt:abcdefghijk", false).hort, {});
  assert.equal(settHort(d, "artist:a", true), d);
});

test("bryteren: av betyr at nye kort ikke huskes, men det som er der, blir liggende", () => {
  const paa = registrerSett(tomHistorikk(), "artist:a", 1000);
  const av = settAv(paa, true);
  assert.equal(registrerSett(av, "artist:b", 2000), av);
  assert.equal(erSett(av, "artist:a"), true);
  // «Hørt» trykker studenten selv, så det virker fortsatt.
  assert.equal(erHort(settHort(av, "yt:abcdefghijk", true, 1), "yt:abcdefghijk"), true);
  assert.deepEqual(tomt(av), { ...tomHistorikk(), av: true }, "tømmingen rører ikke bryteren");
  assert.equal(harHistorikk(tomt(av)), false);
});

test("rekkefølgen er nyeste først, og de eldste går ut når det er fullt", () => {
  let d = tomHistorikk();
  for (const [v, t] of [["artist:a", 3], ["artist:b", 1], ["artist:c", 2]]) d = registrerSett(d, v, t);
  assert.deepEqual(sistSett(d).map((x) => x.vis), ["artist:a", "artist:c", "artist:b"]);
  assert.deepEqual(sistHort(d), []);
  const full = normaliserHistorikk({ sett: Object.fromEntries(Array.from({ length: HISTORIKK_MAKS + 10 }, (_, i) => [`artist:${i}`, i + 1])) });
  assert.equal(Object.keys(full.sett).length, HISTORIKK_MAKS);
  assert.equal(full.sett["artist:0"], undefined);
  assert.ok(full.sett[`artist:${HISTORIKK_MAKS + 9}`]);
});

test("ødelagt eller fremmed innhold blir til gyldig form", () => {
  for (const raa of [null, 7, "x", [], { sett: [], hort: "x" }]) assert.deepEqual(normaliserHistorikk(raa), tomHistorikk());
  const d = normaliserHistorikk({ av: "ja", sett: { "artist:a": 5, "javascript:x": 5, "artist:b": "i går", "artist:c": -1, "yt:abcdefghijk": 5 }, hort: { "artist:a": 5, "yt:abcdefghijk": 7.9 } });
  assert.deepEqual(d, { v: 1, av: false, sett: { "artist:a": 5 }, hort: { "yt:abcdefghijk": 7 } });
});

test("flettingen tar med alt fra begge, med det siste tidspunktet, og beholder bryteren her", () => {
  const her = { v: 1, av: true, sett: { "artist:a": 10, "artist:b": 5 }, hort: {} };
  const kopi = { v: 1, av: false, sett: { "artist:a": 3, "artist:b": 9, "artist:c": 1 }, hort: { "yt:abcdefghijk": 4 } };
  const r = flettHistorikk(her, kopi);
  assert.deepEqual(r.data, { v: 1, av: true, sett: { "artist:a": 10, "artist:b": 9, "artist:c": 1 }, hort: { "yt:abcdefghijk": 4 } });
  assert.equal(r.nye, 2);
  assert.equal(flettHistorikk(r.data, kopi).nye, 0, "samme kopi to ganger gir ikke noe nytt");
});

test("kopien: historikken følger med, også uten lister, og gamle kopier virker", () => {
  const h = settHort(registrerSett(tomHistorikk(), "artist:a", 5), "yt:abcdefghijk", true, 6);
  const medBegge = lesKopi(kopiTekst(lagListe(tomListe(), "A").data, { historikk: h }));
  assert.equal(medBegge.data.lister.length, 1);
  assert.deepEqual(medBegge.historikk, h);
  assert.deepEqual(lesKopi(kopiTekst(tomListe(), { historikk: h })).historikk, h);
  // En kopi av én liste (delt som fil) har aldri historikk.
  const bareListe = kopiTekst(lagListe(tomListe(), "A").data);
  assert.equal("historikk" in JSON.parse(bareListe), false);
  assert.deepEqual(lesKopi(bareListe).historikk, tomHistorikk());
  assert.match(lesKopi(kopiTekst(tomListe(), { historikk: tomHistorikk() })).feil, /ingenting i denne/);
});

const yt = (id, year, label = id) => ({ url: `https://www.youtube.com/watch?v=${id}`, label, year });
const ARTISTER = [
  { id: "a", name: "A", metaGenre: "Jazz", influenceStart: 1925, musicExamples: [yt("aaaaaaaaaaa", 1928), yt("bbbbbbbbbbb", 1933)] },
  { id: "b", name: "B", metaGenre: "Jazz", influenceStart: 1935, musicExamples: [yt("aaaaaaaaaaa", 1928), { url: "https://open.spotify.com/x", label: "Ikke YouTube" }] },
  { id: "c", name: "C", metaGenre: "Rock", musicExamples: [yt("ccccccccccc", null)] },
];
const NODER = [{ l: "Swing", f: "Swing", g: "Jazz" }, { l: "Punk", g: "Rock" }, { l: "Funk", g: "Soul" }];

test("gruppene: kort og låter per metasjanger og tiår, hver låt én gang", () => {
  const g = lagGrupper({ artister: ARTISTER, noder: NODER, metasjangre: ["Jazz", "Rock", "Soul"], tiar: [1920, 1930, 1940] });
  assert.deepEqual(g.map((x) => x.id), ["meta:Jazz", "meta:Rock", "tiår:1920", "tiår:1930"], "tomme grupper er utelatt");
  const [jazz, , t20, t30] = g;
  assert.deepEqual(jazz.kort.map((k) => k.vis), ["sjanger:Swing", "artist:a", "artist:b"]);
  assert.deepEqual(jazz.lytt.map((k) => k.vis), ["yt:aaaaaaaaaaa", "yt:bbbbbbbbbbb"]);
  assert.equal(jazz.lytt[0].navn, "aaaaaaaaaaa (A)");
  // Artisten står i tiåret hen kom til, og låta i året den er fra.
  assert.deepEqual(t20.kort.map((k) => k.vis), ["tiår:1920", "artist:a"]);
  assert.deepEqual(t30.kort.map((k) => k.vis), ["tiår:1930", "artist:b"]);
  assert.deepEqual(t30.lytt.map((k) => k.vis), ["yt:bbbbbbbbbbb"]);
});

test("dekningen: tallene og det som mangler", () => {
  const [jazz] = lagGrupper({ artister: ARTISTER, noder: NODER, metasjangre: ["Jazz"], tiar: [] });
  const d = dekning(jazz, settHort(registrerSett(tomHistorikk(), "artist:a", 1), "yt:bbbbbbbbbbb", true, 1));
  assert.deepEqual([d.sett, d.kort, d.hort, d.lytt], [1, 3, 1, 2]);
  assert.deepEqual(d.usette.map((k) => k.vis), ["sjanger:Swing", "artist:b"]);
  assert.deepEqual(d.uhorte.map((k) => k.vis), ["yt:aaaaaaaaaaa"]);
});

test("lagringen: historikken har sin egen plass, og «slett alt» tar begge", async () => {
  const lager = new Map();
  globalThis.localStorage = {
    setItem: (k, v) => lager.set(k, String(v)), getItem: (k) => lager.get(k) ?? null, removeItem: (k) => lager.delete(k),
  };
  const meldt = [];
  globalThis.document = { dispatchEvent: (e) => { meldt.push(e.type); return true; } };
  const { lesHistorikk, endreHistorikk, endreLister, lesLister, slettAlt } = await import("../../js/egne/egne-lager.js");
  endreHistorikk((d) => registrerSett(d, "artist:a", 5));
  assert.deepEqual(meldt, ["pensum:historikk-endret"]);
  assert.equal(endreHistorikk((d) => registrerSett(d, "varmekart")), true);
  assert.equal(meldt.length, 1, "ingen endring: ingen skriving og ingen hendelse");
  endreLister((d) => lagListe(d, "A").data);
  assert.deepEqual([...lager.keys()].sort(), ["pensum-historikk", "pensum-lister"]);
  // Er den ene ødelagt, er den andre urørt.
  lager.set("pensum-historikk", "{ødelagt");
  assert.deepEqual(lesHistorikk(), tomHistorikk());
  assert.equal(lesLister().lister.length, 1);
  slettAlt();
  assert.deepEqual([...lager.keys()], []);
  delete globalThis.localStorage;
  delete globalThis.document;
});

test("knappene og haken er borte for læreren, når bryteren er av, og på lerretet", () => {
  const css = les("css/styles.css");
  const regel = css.slice(css.indexOf("body:not(.role-student) :is(.hort-knapp"), css.indexOf(".hort-knapp svg, .sett-merke svg"));
  for (const v of ["body:not(.role-student)", "body:is(.laerer-okt, .is-teacher)", "html.skjul-egne-lister", "body.presentasjon:not(.pres-gjennomgang)"]) {
    assert.ok(regel.includes(`${v} :is(.hort-knapp, .hort-boks, .sett-merke, .notat-knapp, .notat-felt)`), v);
  }
  assert.match(regel, /\{ display: none !important; \}/);
});
