// Mine lister (v7.60, js/egne/): modellen, lagringen og koblingen til sidene.
import "../helpers/seed-model.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  tomt, listeVis, normaliserLister, lagListe, giNavn, slettListe, leggTil, fjern, flytt, finnListe, sortert,
  listerMed, tallTekst, flett, LISTE_MAKS, POST_MAKS, NAVN_MAKS,
  leggInnListe, finnFra,
} from "../../js/egne/egne-modell.js";
import { listeLenke, erListeLenke, lesListeLenke, LENKE_MAKS } from "../../js/egne/egne-lenke.js";
import { kopiTekst, kopiFilnavn, lesKopi, KOPI_TYPE } from "../../js/egne/egne-kopi.js";
import { UTSKRIFT_TYPER } from "../../js/utskrift/utskrift-modell.js";

const les = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");

// En liste med de oppgitte adressene, og dataene den ligger i.
function medPoster(...vis) {
  let { data, id } = lagListe(tomt(), "Blues", 1000);
  for (const v of vis) data = leggTil(data, id, { vis: v, navn: v }, { naa: 1000 }).data;
  return { data, id };
}
const rekke = (data, id) => finnListe(data, id).poster.map((p) => p.vis);

// --- modellen ---------------------------------------------------------------

test("listeVis: det som kan stå i heftet, uten modus og starttidspunkt", () => {
  assert.equal(listeVis("artist:abc"), "artist:abc");
  assert.equal(listeVis("yt:abcdefghijk::95"), "yt:abcdefghijk", "starttidspunktet hører til eksempelet, ikke posten");
  assert.equal(listeVis("tiår:1950:tech"), "tiår:1950");
  assert.equal(listeVis("side:rotter"), "side:rotter");
  for (const v of ["varmekart", "tidslinje", "slide:x", "time:x", "artist", "side:appGuide", "side:toString", "tiår:femti", "javascript:alert(1)", "", null, 7]) {
    assert.equal(listeVis(v), null, String(v));
  }
  for (const t of UTSKRIFT_TYPER) {
    const id = { "tiår": "1950", side: "rotter" }[t] || "x";
    assert.ok(listeVis(`${t}:${id}`), `${t} kan stå i en liste, som i heftet`);
  }
});

test("lage, navngi og slette lister", () => {
  const forst = lagListe(tomt(), "  Uke   39 ", 5);
  assert.equal(finnListe(forst.data, forst.id).navn, "Uke 39");
  assert.equal(lagListe(tomt(), "   ").id, null, "uten navn lages ingenting");
  assert.equal(lagListe(tomt(), "x".repeat(200)).data.lister[0].navn.length, NAVN_MAKS);
  const nytt = giNavn(forst.data, forst.id, "Eksamen", 9);
  assert.equal(finnListe(nytt, forst.id).navn, "Eksamen");
  assert.equal(finnListe(nytt, forst.id).endret, 9);
  assert.equal(giNavn(forst.data, forst.id, " "), forst.data, "et tomt navn endrer ingenting");
  assert.deepEqual(slettListe(nytt, forst.id).lister, []);
  assert.equal(finnListe(forst.data, forst.id).navn, "Uke 39", "inndata røres ikke");
});

test("legge til: hvert mål én gang, sist i lista, og på plassen sin ved Angre", () => {
  const { data, id } = medPoster("artist:a", "artist:b", "artist:c");
  assert.equal(leggTil(data, id, { vis: "artist:a" }).status, "fantes");
  assert.equal(leggTil(data, id, { vis: "varmekart" }).status, "ugyldig");
  assert.equal(leggTil(data, "finnes-ikke", { vis: "artist:x" }).status, "mangler");
  const uten = fjern(data, id, "artist:b");
  assert.deepEqual(rekke(uten, id), ["artist:a", "artist:c"]);
  assert.deepEqual(rekke(leggTil(uten, id, { vis: "artist:b" }, { plass: 1 }).data, id), ["artist:a", "artist:b", "artist:c"]);
  assert.equal(fjern(data, id, "artist:x"), data, "ingenting å fjerne: samme objekt");
});

test("flytte: opp, ned, og aldri utenfor lista", () => {
  const { data, id } = medPoster("artist:a", "artist:b", "artist:c");
  assert.deepEqual(rekke(flytt(data, id, "artist:c", 0), id), ["artist:c", "artist:a", "artist:b"]);
  assert.deepEqual(rekke(flytt(data, id, "artist:a", 99), id), ["artist:b", "artist:c", "artist:a"]);
  assert.equal(flytt(data, id, "artist:a", -1), data, "alt øverst");
  assert.equal(flytt(data, id, "artist:x", 1), data);
  assert.equal(flytt(data, id, "artist:a", NaN), data);
});

test("takene: 200 lister og 500 poster", () => {
  let data = tomt();
  for (let i = 0; i < LISTE_MAKS; i++) data = lagListe(data, `L${i}`).data;
  assert.equal(lagListe(data, "en til").id, null);
  const mange = normaliserLister({ lister: [{ id: "a", navn: "A", poster: Array.from({ length: POST_MAKS + 50 }, (_, i) => ({ vis: `artist:${i}` })) }] });
  assert.equal(mange.lister[0].poster.length, POST_MAKS);
  assert.equal(leggTil(mange, "a", { vis: "artist:ny" }).status, "full");
});

test("normaliserLister tåler søppel, og mister ikke poster fordi innholdet ikke er lastet", () => {
  for (const raa of [null, 7, "x", [], { lister: "nei" }, { lister: [null, 3, { id: "<b>" }, { navn: "uten id" }] }]) {
    assert.deepEqual(normaliserLister(raa), tomt());
  }
  const n = normaliserLister({ lister: [
    { id: "a", navn: "", endret: "i går", poster: [{ vis: "artist:x", navn: "X" }, { vis: "artist:x" }, { vis: "tull" }, null, { vis: "sjanger:Finnes ikke i treet" }] },
    { id: "a", navn: "samme id" },
  ] });
  assert.equal(n.lister.length, 1);
  assert.equal(n.lister[0].navn, "Uten navn");
  assert.deepEqual(n.lister[0].poster.map((p) => p.vis), ["artist:x", "sjanger:Finnes ikke i treet"]);
});

test("oversikten: sist endret først, listene et mål ligger i, og tallene", () => {
  let { data, id } = medPoster("artist:a", "yt:abcdefghijk");
  const to = lagListe(data, "Soul", 2000);
  data = to.data;
  assert.deepEqual(sortert(data).map((l) => l.navn), ["Soul", "Blues"]);
  assert.deepEqual(listerMed(data, "yt:abcdefghijk::30").map((l) => l.id), [id]);
  assert.deepEqual(listerMed(data, "varmekart"), []);
  assert.equal(tallTekst(finnListe(data, id)), "1 kort og 1 lytteeksempel");
  assert.equal(tallTekst(finnListe(data, to.id)), "Tom");
  assert.equal(tallTekst({ poster: [{ vis: "yt:a" }, { vis: "yt:b" }] }), "2 lytteeksempler");
});

// --- kopien -----------------------------------------------------------------

test("kopien leses tilbake uendret, og fremmede filer avvises med en forklaring", () => {
  const { data } = medPoster("artist:a", "yt:abcdefghijk");
  assert.deepEqual(lesKopi(kopiTekst(data)).data, data);
  assert.match(kopiFilnavn(new Date(2026, 11, 5).getTime()), /^mine-lister-2026-12-05\.json$/);
  assert.match(lesKopi("ikke json").feil, /ikke en kopi/);
  assert.match(lesKopi('{"artists":[]}').feil, /ikke en kopi/);
  assert.match(lesKopi("null").feil, /ikke en kopi/);
  assert.match(lesKopi(JSON.stringify({ type: KOPI_TYPE, v: 99, lister: [] })).feil, /nyere utgave/);
  assert.match(lesKopi(JSON.stringify({ type: KOPI_TYPE, v: 1, lister: [] })).feil, /ingenting i denne/);
});

test("å hente fra kopi sletter ingen lister, og den som er endret sist beholdes", () => {
  const { data, id } = medPoster("artist:a");
  const nyere = leggTil(data, id, { vis: "artist:b" }, { naa: 5000 }).data;
  const annen = lagListe(tomt(), "Bare i kopien", 1).data;

  const inn = flett(data, { lister: [...nyere.lister, ...annen.lister] });
  assert.deepEqual([inn.nye, inn.oppdatert], [1, 1]);
  assert.deepEqual(rekke(inn.data, id), ["artist:a", "artist:b"]);

  const gammel = flett(nyere, data);
  assert.deepEqual([gammel.nye, gammel.oppdatert], [0, 0]);
  assert.deepEqual(rekke(gammel.data, id), ["artist:a", "artist:b"], "en gammel kopi skriver ikke over det nye");

  const lokal = lagListe(data, "Bare her", 1).data;
  assert.equal(flett(lokal, data).data.lister.length, 2, "lister som ikke er i kopien, står");
});

// --- lagringen --------------------------------------------------------------

test("lagringen: hver endring leser det nyeste, og sperret lagring går i minnet", async () => {
  const lager = new Map();
  let sperret = false;
  globalThis.localStorage = {
    setItem: (k, v) => { if (sperret) throw new Error("QuotaExceededError"); lager.set(k, String(v)); },
    getItem: (k) => (lager.has(k) ? lager.get(k) : null),
    removeItem: (k) => lager.delete(k),
  };
  let meldt = 0;
  globalThis.document = { dispatchEvent: () => { meldt++; return true; } };
  const { lesLister, endreLister, slettAlt, kanLagre } = await import("../../js/egne/egne-lager.js");

  assert.deepEqual(lesLister(), tomt());
  let id;
  assert.equal(endreLister((d) => { const r = lagListe(d, "A"); id = r.id; return r.data; }), true);
  assert.equal(meldt, 1);
  assert.equal(lesLister(), lesLister(), "parses bare på nytt når noe er endret");

  // En annen fane legger til: neste endring her bygger på den.
  lager.set("pensum-lister", JSON.stringify(leggTil(lesLister(), id, { vis: "artist:fra-annen-fane" }).data));
  endreLister((d) => leggTil(d, id, { vis: "artist:herfra" }).data);
  assert.deepEqual(rekke(lesLister(), id), ["artist:fra-annen-fane", "artist:herfra"]);

  // Full eller sperret lagring: ingenting går tapt mens siden er åpen.
  sperret = true;
  assert.equal(kanLagre(), false);
  assert.equal(endreLister((d) => leggTil(d, id, { vis: "artist:c" }).data), false);
  assert.equal(rekke(lesLister(), id).length, 3);
  sperret = false;
  assert.equal(endreLister((d) => d), true, "lagres så snart det går igjen");
  assert.equal(kanLagre(), true);
  assert.equal(JSON.parse(lager.get("pensum-lister")).lister[0].poster.length, 3);

  // Uleselig innhold legges til side i stedet for å skrives over.
  lager.set("pensum-lister", "{ødelagt");
  assert.deepEqual(lesLister(), tomt());
  endreLister((d) => lagListe(d, "Ny").data);
  assert.equal(lager.get("pensum-lister-skadet"), "{ødelagt");

  slettAlt();
  assert.deepEqual([...lager.keys()], [], "slett alt tar også det som var lagt til side");
  delete globalThis.localStorage;
  delete globalThis.document;
});

// --- deling (v7.61) ----------------------------------------------------------

const SIDE = "https://eksempel.no/index.html";
const hashen = (url) => new URL(url).hash;
// En lenke laget for hånd, med hva som helst i.
async function egenLenke(innhold) {
  const tekst = typeof innhold === "string" ? innhold : JSON.stringify(innhold);
  const strom = new Blob([tekst]).stream().pipeThrough(new CompressionStream("deflate"));
  return `#liste=${Buffer.from(await new Response(strom).arrayBuffer()).toString("base64url")}`;
}

test("lenka: lista kommer fram med navn og rekkefølge, og alt står etter #", async () => {
  let { data, id } = lagListe(tomt(), "Uke 39: «blått» & æøå 🎷", 1000);
  for (const [vis, navn] of [["artist:a", "Bo Diddley"], ["yt:abcdefghijk", "Låt (Artist)"], ["sjanger:R&B / Soul", "R&B / Soul"]]) {
    data = leggTil(data, id, { vis, navn }, { naa: 1000 }).data;
  }
  const url = await listeLenke(finnListe(data, id), SIDE);
  assert.match(url, /^https:\/\/eksempel\.no\/index\.html#liste=[A-Za-z0-9_-]+$/, "alt står etter #, som ikke sendes til serveren");
  assert.equal(erListeLenke(hashen(url)), true);
  const { liste } = await lesListeLenke(hashen(url));
  assert.equal(liste.navn, "Uke 39: «blått» & æøå 🎷");
  assert.deepEqual(liste.poster.map((p) => [p.vis, p.navn]), [["artist:a", "Bo Diddley"], ["yt:abcdefghijk", "Låt (Artist)"], ["sjanger:R&B / Soul", "R&B / Soul"]]);
  assert.equal(liste.fra, id);
});

test("lagt inn fra en lenke: ny id, og den som har lista fra før, blir kjent igjen", async () => {
  const { data, id } = medPoster("artist:a", "artist:b");
  const { liste } = await lesListeLenke(hashen(await listeLenke(finnListe(data, id), SIDE)));
  assert.equal(finnFra(data, liste.fra).id, id, "avsenderen har den alt");
  assert.equal(finnFra(tomt(), liste.fra), null);
  const inn = leggInnListe(tomt(), liste, 5000);
  assert.notEqual(inn.id, id);
  const l = finnListe(inn.data, inn.id);
  assert.deepEqual([l.laget, l.endret, l.poster[0].lagt], [5000, 5000, 5000]);
  assert.equal(finnFra(inn.data, id).id, inn.id);
  // Deles den videre, er opphavet det samme.
  assert.equal((await lesListeLenke(hashen(await listeLenke(l, SIDE)))).liste.fra, id);
  // Opphavet overlever lagringen, og en vilkårlig tekst slipper ikke inn der.
  assert.equal(normaliserLister(JSON.parse(JSON.stringify(inn.data))).lister[0].fra, id);
  assert.equal(normaliserLister({ lister: [{ id: "x", fra: "<b>" }] }).lister[0].fra, undefined);
  assert.equal(finnFra(data, null), null);
  let full = tomt();
  for (let i = 0; i < LISTE_MAKS; i++) full = lagListe(full, `L${i}`).data;
  assert.equal(leggInnListe(full, liste).id, null);
});

test("lenka: vanlige lister får plass, og en som er for lang, gir null", async () => {
  const tilfeldig = (n) => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(n))).toString("base64url").replace(/[-_]/g, "x");
  const stor = (n) => ({ id: "a", navn: "Stor", poster: Array.from({ length: n }, (_, i) => ({ vis: `artist:${tilfeldig(15)}`, navn: `Fornavn${i} Etternavn` })) });
  const hundre = await listeLenke(stor(100), SIDE);
  assert.ok(hundre && hundre.length <= LENKE_MAKS, "100 kort går i en lenke");
  assert.equal(await listeLenke(stor(500), SIDE), null);
});

test("ødelagte og ondsinnede lenker: feil med forklaring, og bare gyldige adresser slipper inn", async () => {
  const hel = hashen(await listeLenke(finnListe(...Object.values(medPoster("artist:a", "artist:b"))), SIDE));
  for (const h of ["#liste=", "#liste=abc", "#liste=%%%", hel.slice(0, -6), await egenLenke("ikke json"), `#liste=${"A".repeat(30000)}`]) {
    assert.match((await lesListeLenke(h)).feil, /ødelagt eller ikke hel/, h.slice(0, 40));
  }
  assert.equal(erListeLenke("#innstillinger"), false);
  assert.equal(erListeLenke(""), false);
  // Pakker seg ut til 20 MB: stoppes før det er lest.
  assert.match((await lesListeLenke(await egenLenke(" ".repeat(20_000_000)))).feil, /ødelagt/);
  assert.match((await lesListeLenke(await egenLenke({ v: 1, n: "Tom", p: [["varmekart", "x"]] }))).feil, /ingen kort/);
  assert.match((await lesListeLenke(await egenLenke({ v: 2, n: "Ny", p: [["artist:a", "A"]] }))).feil, /nyere utgave/);
  assert.match((await lesListeLenke(await egenLenke("null"))).feil, /ingen kort/);
  const { liste } = await lesListeLenke(await egenLenke({ v: 1, i: "<img>", n: ["x"], p: [["javascript:alert(1)", "a"], ["artist:a", "<img src=x onerror=alert(1)>"], ["artist:a", "to ganger"], 7, null] }));
  assert.deepEqual(liste.poster.map((p) => p.vis), ["artist:a"]);
  assert.equal(liste.fra, null);
});

test("fila med én liste heter det samme som lista", () => {
  const naa = new Date(2026, 11, 5).getTime();
  assert.equal(kopiFilnavn(naa, "Uke 39: Blått & grønt"), "uke-39-blått-grønt-2026-12-05.json");
  assert.equal(kopiFilnavn(naa, "🎷"), "liste-2026-12-05.json");
});

// --- koblingen til sidene ---------------------------------------------------

test("bokmerket står i toppmenyen på alle sidene, og er skjult for studentene til bryteren er på", () => {
  for (const f of ["index.html", "teacher.html", "tre.html", "student.html", "utskrift.html"]) {
    const s = les(f);
    const nav = s.slice(s.indexOf('<nav class="nav">'), s.indexOf("</nav>"));
    assert.match(nav, /<a href="index\.html\?lister=1" class="nav-icon nav-lister"( data-lister)? title="Mine lister" aria-label="Mine lister">/, f);
    // Bare sidene med kort åpner vinduet selv; de andre følger lenka.
    assert.equal(nav.includes(" data-lister"), !["student.html", "utskrift.html"].includes(f), f);
  }
  assert.match(les("js/felles/feature-flags.js"), /\n  egneLister: +true,/);
  assert.match(les("js/laerer/teacher-desk.js"), /\{ id: "egneLister", navn: "[^"]+", student: \["egneLister"\] \}/);
  const css = les("css/styles.css");
  assert.match(css, /html\.skjul-egne-lister body\.role-student :is\(\.nav-icon\.nav-lister, \.liste-knapp, \.kort-liste\) \{ display: none !important; \}/);
  assert.match(css, /body\.presentasjon:not\(\.pres-gjennomgang\) :is\(\.liste-knapp, \.kort-liste\) \{ display: none !important; \}/,
    "med i studentens gjennomgang, borte på lerretet");
});

test("knappen på radene: adressen, navnet for skjermleseren, og ingen knapp for det som ikke kan lagres", async () => {
  const { listeKnappHtml } = await import("../../js/egne/liste-knapp.js");
  const html = listeKnappHtml({ vis: "artist:a\"b", navn: 'Bo <b> "Diddley"' });
  assert.match(html, /class="kort-liste"/);
  assert.match(html, /data-liste-vis="artist:a&quot;b"/);
  assert.match(html, /aria-label="Bo &lt;b&gt; &quot;Diddley&quot;: Legg til i liste"/);
  assert.equal(listeKnappHtml({ vis: "varmekart", navn: "x" }), "");
});
