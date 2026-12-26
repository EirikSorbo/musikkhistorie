import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { metaRader } from "../../js/ui/ui-helpers.js";
import { FLATER, NIVAA_SEKT, erSynlig, faktaSynlig, artistPlassering, sjangerPlassering, ytMaal, ytEmbedUrl, ytWatchUrl, medStarttid, starttidTekst, parseTid, formatTid, normaliserPlaner, klampStopp, nyPlanId, planPosisjon, tellerTekst, planOversikt, oversiktStatus, lytteeksempelNavn, OVERSIKT_KATEGORIER, innsettingsIndeks, medStoppSattInn, presTast, samleTast, PRES_TASTER, historikkBesok, historikkSteg, historikkTilbake, erPlanVideo, normaliserHistorikk, TOM_HISTORIKK, HISTORIKK_MAKS, YT_TONING_MS, toningsSteg, notatNokkel, lerretAvstem, lerretTast, ytFolg, LERRET_PRIVAT, treUtsnitt, treTransform, gjennomgangLenke, GJENNOMGANG_TILBAKE, planTilgang, nesteUtenSlide, GJENNOMGANG_PARAM, tellerUtenSlides, antallStopp } from "../../js/visning/presentasjon-modell.js";
import { lesJs } from "../helpers/js-filer.js";

// Brukerens visningsregler 2026-09-17 (v5.29). Låst her fordi de er
// pedagogiske valg, ikke implementasjonsdetaljer: et uskyldig «rydd opp i
// nivålistene» skal ikke kunne dra kildene inn på lerretet igjen.
test("kilder vises ALDRI i visning, uansett nivå eller unntak", () => {
  for (const flate of ["artist", "sjanger", "tech", "tiår", "historie"]) {
    for (const n of [1, 2, 3]) {
      assert.equal(erSynlig(flate, "kilder", n), false, `${flate} nivå ${n}`);
    }
    assert.equal(erSynlig(flate, "kilder", 3, { [`${flate}.kilder`]: true }), false,
      "heller ikke som unntak i tannhjul-panelet");
  }
  // Og de står ikke i panelet, så ingen død avkryssing.
  for (const seksjoner of Object.values(FLATER)) {
    assert.ok(!seksjoner.some((s) => s.id === "kilder"));
  }
});

test("artistnivåene: bilde + levetid + innflytelseslinje + lytteeksempler, så tags og beslektede", () => {
  const synlig = (sekt, n) => erSynlig("artist", sekt, n);
  // Nivå 1: bildet i fokus, levetiden og stripa — ikke årstallslinja.
  assert.equal(synlig("bilde", 1), true);
  assert.equal(synlig("stripe", 1), true);
  assert.equal(faktaSynlig("artist", "levetid", 1), true);
  // Bare levetiden av faktalinjene på lerretet (brukerkrav 2026-09-19: heller
  // ikke innflytelse, plateselskap og virkested på nivå 3).
  for (const n of [1, 2, 3]) {
    for (const linje of ["innflytelse", "plateselskap", "virkested"]) {
      assert.equal(faktaSynlig("artist", linje, n), false, `${linje} på nivå ${n}`);
    }
    assert.equal(faktaSynlig("artist", "levetid", n), true);
  }
  // Lytteeksemplene står fra nivå 1 (brukerkrav 2026-09-19).
  assert.equal(synlig("lytte", 1), true);
  assert.equal(synlig("lytte", 2), true);
  // Nivå 2: + instrument/sjanger og de beslektede artistene (brukerkrav
  // 2026-09-29; før v5.85 bare på nivå 3).
  assert.equal(synlig("tags", 1), false);
  assert.equal(synlig("tags", 2), true);
  assert.equal(synlig("beslektede", 1), false);
  assert.equal(synlig("beslektede", 2), true, "beslektede artister fra nivå 2");
  assert.equal(synlig("beskrivelse", 2), false, "beskrivelsen hører til nivå 3");
  // Nivå 3: alt annet, unntatt oppsummeringspunktene (de hører til nivå 2).
  for (const { id } of FLATER.artist) assert.equal(synlig(id, 3), id !== "punkter", id);
});

test("tiårstekstene står fra nivå 1, tech skjuler kategori og instrument", () => {
  assert.equal(erSynlig("tiår", "tekst", 1), true);
  assert.equal(erSynlig("tiår", "tidslinje", 1), true);
  for (const n of [1, 2, 3]) {
    assert.equal(faktaSynlig("tech", "kategori", n), false, `nivå ${n}`);
    assert.equal(faktaSynlig("tech", "instrument", n), false, `nivå ${n}`);
  }
  // Årstallene på innovasjonskortet er hele poenget og blir stående.
  assert.equal(faktaSynlig("tech", "oppfunnet", 1), true);
  assert.equal(faktaSynlig("tech", "tatt-i-bruk", 1), true);
  // Artistens instrumentlinje er en annen flate og røres ikke.
  assert.equal(faktaSynlig("artist", "instrument", 1), true);
});

test("parseTid/formatTid: mm:ss, sekunder og YouTubes egen t-form", () => {
  assert.equal(parseTid("1:23"), 83);
  assert.equal(parseTid("83"), 83);
  assert.equal(parseTid("1m30s"), 90);
  assert.equal(parseTid("2h3m4s"), 7384);
  assert.equal(parseTid("1:02:03"), 3723);
  assert.equal(parseTid("90s"), 90);
  assert.equal(parseTid(""), null);
  assert.equal(parseTid("tull"), null);
  assert.equal(parseTid("-5"), null);
  assert.equal(parseTid(null), null);
  assert.equal(formatTid(83), "1:23");
  assert.equal(formatTid(3723), "1:02:03");
  assert.equal(formatTid(0), "", "0 er «fra start», ikke et tidspunkt");
  assert.equal(formatTid(null), "");
  // Rundtur for et tidspunkt læreren faktisk kan sette.
  assert.equal(parseTid(formatTid(275)), 275);
});

test("starttidspunkt: leses fra lenka og settes i embed-URL", () => {
  assert.equal(ytMaal("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90").start, 90);
  assert.equal(ytMaal("https://youtu.be/dQw4w9WgXcQ?t=1m30s").start, 90);
  assert.equal(ytMaal("https://www.youtube.com/watch?v=dQw4w9WgXcQ").start, null);
  assert.match(ytEmbedUrl("https://youtu.be/dQw4w9WgXcQ", { start: 90 }), /[?&]start=90/);
  // Tidspunkt i selve lenka brukes når kalleren ikke overstyrer.
  assert.match(ytEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42"), /[?&]start=42/);
  assert.match(ytEmbedUrl("https://youtu.be/dQw4w9WgXcQ", { jsapi: true }), /enablejsapi=1/);
  assert.match(ytWatchUrl("dQw4w9WgXcQ", null, 90), /[?&]t=90/);
  // Rundtur: stoppets deler → adresse → samme tidspunkt tilbake.
  assert.equal(ytMaal(ytWatchUrl("dQw4w9WgXcQ", null, 275)).start, 275);
});

// yt-stoppene (v5.28) lagrer bare ID-ene; ytWatchUrl må gi en adresse ytMaal
// leser tilbake identisk, ellers spiller stoppet noe annet enn det som ble
// tatt opp.
// v5.88: starttidsfeltet i lytteeksempel-raden skriver tiden inn i lenka.
test("medStarttid: skriver, bytter og fjerner t= i YouTube-lenker", () => {
  // Uten tid fra før: t=…s bakerst, samme form som de lagrede lenkene.
  assert.equal(medStarttid("https://www.youtube.com/watch?v=lNj9zzVaPzs", 90),
    "https://www.youtube.com/watch?v=lNj9zzVaPzs&t=90s");
  // En tid som står der, byttes på samme plass; andre parametre står urørt.
  assert.equal(medStarttid("https://youtu.be/lNj9zzVaPzs?si=Ab12&t=83", 395),
    "https://youtu.be/lNj9zzVaPzs?si=Ab12&t=395s");
  // Tom eller 0 fjerner tiden, også den gamle start=-formen, uten hengende «?».
  assert.equal(medStarttid("https://youtu.be/lNj9zzVaPzs?t=83", null), "https://youtu.be/lNj9zzVaPzs");
  assert.equal(medStarttid("https://www.youtube.com/watch?v=lNj9zzVaPzs&start=40", 0),
    "https://www.youtube.com/watch?v=lNj9zzVaPzs");
  // Rundtur: ytMaal leser det medStarttid skrev.
  assert.equal(ytMaal(medStarttid("https://youtu.be/lNj9zzVaPzs", 3723)).start, 3723);
  // Ikke YouTube, eller ikke en lenke: returneres uendret.
  assert.equal(medStarttid("https://open.spotify.com/track/abc", 90), "https://open.spotify.com/track/abc");
  assert.equal(medStarttid("ikke en lenke", 90), "ikke en lenke");
});

test("starttidTekst: tiden i lenka som m:ss, tom uten tid", () => {
  assert.equal(starttidTekst("https://www.youtube.com/watch?v=lNj9zzVaPzs&t=395s"), "6:35");
  assert.equal(starttidTekst("https://youtu.be/lNj9zzVaPzs?t=1m30s"), "1:30");
  assert.equal(starttidTekst("https://youtu.be/lNj9zzVaPzs"), "");
  assert.equal(starttidTekst(""), "");
});

test("ytWatchUrl: rundtur mot ytMaal", () => {
  assert.deepEqual(ytMaal(ytWatchUrl("dQw4w9WgXcQ", null)), { video: "dQw4w9WgXcQ", list: null, start: null });
  assert.deepEqual(ytMaal(ytWatchUrl("dQw4w9WgXcQ", "PLabc123456789")), { video: "dQw4w9WgXcQ", list: "PLabc123456789", start: null });
  assert.deepEqual(ytMaal(ytWatchUrl(null, "PLabc123456789")), { video: null, list: "PLabc123456789", start: null });
});

test("normaliserPlaner: vasker søppel og bevarer det gyldige", () => {
  const raa = {
    plan1: { tittel: "  Uke 39  ", laget: "2026-09-17", stopp: [
      { vis: "artist:abc", nivaa: 2, unntak: { "artist.kilder": false } },
      { vis: "varmekart", nivaa: "7" },          // nivå utenfor 1-3 droppes
      { vis: "" },                                // tomt mål droppes
      { nivaa: 2 },                               // mangler vis: droppes
      { vis: "tiår:1950:society", unntak: ["x"] } // unntak må være objekt
    ] },
    plan2: "ikke et objekt",
    plan3: { stopp: "ikke en liste" },
  };
  const ut = normaliserPlaner(raa);
  assert.deepEqual(Object.keys(ut).sort(), ["plan1", "plan3"]);
  assert.equal(ut.plan1.tittel, "Uke 39");
  assert.deepEqual(ut.plan1.stopp, [
    { vis: "artist:abc", nivaa: 2, unntak: { "artist.kilder": false } },
    { vis: "varmekart" },
    { vis: "tiår:1950:society" },
  ]);
  assert.equal(ut.plan3.tittel, "(uten tittel)");
  assert.deepEqual(ut.plan3.stopp, []);
  assert.deepEqual(normaliserPlaner(null), {});
  assert.deepEqual(normaliserPlaner("tull"), {});
});

test("klampStopp: klemmes i [0, antall-1], ingen rundgang", () => {
  assert.equal(klampStopp(0, 5), 0);
  assert.equal(klampStopp(4, 5), 4);
  assert.equal(klampStopp(5, 5), 4, "etter siste stopp blir man stående");
  assert.equal(klampStopp(-1, 5), 0, "før første stopp blir man stående");
  assert.equal(klampStopp(2.9, 5), 2);
  assert.equal(klampStopp(NaN, 5), 0);
  assert.equal(klampStopp(3, 0), 0, "tom plan gir alltid 0");
});

test("nyPlanId: URL-vennlig og unik nok", () => {
  const id = nyPlanId();
  assert.match(id, /^plan-[a-z2-9]{6}$/);
  assert.notEqual(nyPlanId(), nyPlanId());
});

const kilde = (f) => lesJs(f);

test("nivålistene bruker bare seksjoner flaten faktisk har", () => {
  for (const [flate, nivaaer] of Object.entries(NIVAA_SEKT)) {
    const gyldige = new Set(FLATER[flate].map((s) => s.id));
    for (const [nivaa, liste] of Object.entries(nivaaer)) {
      for (const sekt of liste) {
        assert.ok(gyldige.has(sekt), `${flate} nivå ${nivaa}: «${sekt}» finnes ikke i FLATER`);
      }
    }
  }
});

test("erSynlig: nivåene er kumulative og nivå 3 viser alt (unntatt oppsummeringspunktene)", () => {
  for (const [flate, seksjoner] of Object.entries(FLATER)) {
    for (const { id } of seksjoner) {
      // Punktene er det ene bevisste unntaket (brukervalg 2026-09-24): nivå 3
      // viser hele beskrivelsen UTEN punktene. Se testen under.
      if (id === "punkter") continue;
      assert.equal(erSynlig(flate, id, 3), true, `${flate}.${id} må vises på Alt`);
      // Kumulativt: alt nivå 1 viser, viser også nivå 2.
      if (erSynlig(flate, id, 1)) {
        assert.equal(erSynlig(flate, id, 2), true, `${flate}.${id}: nivå 2 må omfatte nivå 1`);
      }
    }
  }
  assert.equal(erSynlig("artist", "verk", 1), false);
  assert.equal(erSynlig("sjanger", "beskrivelse", 2), true);
});

test("oppsummeringspunktene (v5.50): bare nivå 2, der de erstatter beskrivelsen", () => {
  for (const flate of ["artist", "sjanger", "tech"]) {
    assert.ok(FLATER[flate].some((s) => s.id === "punkter"), `${flate} har punkt-seksjonen i tannhjulpanelet`);
    for (const harPunkter of [true, false]) {
      assert.equal(erSynlig(flate, "punkter", 1, {}, { harPunkter }), false, `${flate}: ikke på nivå 1`);
      assert.equal(erSynlig(flate, "punkter", 2, {}, { harPunkter }), true, `${flate}: på nivå 2`);
      assert.equal(erSynlig(flate, "punkter", 3, {}, { harPunkter }), false, `${flate}: ikke på nivå 3`);
      assert.equal(erSynlig(flate, "beskrivelse", 3, {}, { harPunkter }), true, `${flate}: hele beskrivelsen på nivå 3`);
    }
  }
  // Nivå 2: punktene erstatter beskrivelsen der den stod før (sjanger, tech)...
  for (const flate of ["sjanger", "tech"]) {
    assert.equal(erSynlig(flate, "beskrivelse", 2, {}, { harPunkter: true }), false, `${flate}: punktene i stedet`);
    assert.equal(erSynlig(flate, "beskrivelse", 2, {}, { harPunkter: false }), true, `${flate}: uten punkter står beskrivelsen som før`);
  }
  // ...og artistkortet har aldri hatt beskrivelsen på nivå 2.
  assert.equal(erSynlig("artist", "beskrivelse", 2, {}, { harPunkter: false }), false);
  // Unntak i tannhjulpanelet overstyrer, begge veier.
  assert.equal(erSynlig("sjanger", "punkter", 3, { "sjanger.punkter": true }), true);
  assert.equal(erSynlig("sjanger", "beskrivelse", 2, { "sjanger.beskrivelse": true }, { harPunkter: true }), true);
  assert.equal(erSynlig("tech", "punkter", 2, { "tech.punkter": false }, { harPunkter: true }), false);
  // Andre flater bryr seg ikke.
  assert.equal(erSynlig("tiår", "tekst", 2, {}, { harPunkter: true }), true);
});

test("erSynlig: unntak overstyrer nivået begge veier", () => {
  assert.equal(erSynlig("artist", "verk", 1, { "artist.verk": true }), true);
  assert.equal(erSynlig("artist", "bilde", 3, { "artist.bilde": false }), false);
  // Unntak for en annen flate smitter ikke.
  assert.equal(erSynlig("tech", "beskrivelse", 1, { "artist.beskrivelse": true }), false);
});

test("erSynlig: ukjent flate viser alt, ukjent seksjon bare på Alt", () => {
  assert.equal(erSynlig("varmekart", "hvasomhelst", 1), true);
  assert.equal(erSynlig("artist", "ny-seksjon", 2), false);
  assert.equal(erSynlig("artist", "ny-seksjon", 3), true);
});

// Kontrakten mot renderne: hver seksjons-ID modellen lover, må finnes som
// data-sekt i koden som tegner flaten — ellers er tannhjul-panelet en løgn.
test("data-sekt-merkingen dekker modellens seksjoner", () => {
  // Tiår og historie leses fra SIN modal i markupen, ikke hele fila: begge
  // har data-sekt="tekst", så et fjernet merke på historien slapp gjennom
  // (audit v5.42 funn 9).
  const modaler = kilde("explore-modals.js");
  const modal = (id) => {
    const start = modaler.indexOf(`id="${id}"`);
    const slutt = modaler.indexOf('class="modal-backdrop"', start + 1);
    return modaler.slice(start, slutt === -1 ? undefined : slutt);
  };
  const hvor = {
    artist: kilde("ui.js"),
    sjanger: kilde("genealogy.js"),
    tech: kilde("ui-tech.js"),
    tiår: modal("modal-decade-view"),
    historie: modal("modal-historier"),
  };
  for (const [flate, seksjoner] of Object.entries(FLATER)) {
    for (const { id } of seksjoner) {
      // Renderne merker via sekt("id", …)-hjelperen (ui-helpers.js), statisk
      // markup via literal data-sekt="id" — begge er gyldige merker.
      const ok = hvor[flate].includes(`data-sekt="${id}"`) || hvor[flate].includes(`sekt("${id}"`);
      assert.ok(ok, `${flate}.${id} mangler data-sekt-merke i renderen`);
    }
  }
});

test("kilder vises aldri på lerretet, heller ikke kildelister uten seksjonsmerke", () => {
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.presentasjon \.kilder \{ display: none !important; \}/);
  // Klassen kommer bare fra buildKilderList, så regelen dekker alle flatene.
  assert.match(kilde("util.js"), /return `<div class="kilder"><strong>/);
});

test("ytMaal: vanlige lenkeformer gir video-ID", () => {
  assert.deepEqual(ytMaal("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), { video: "dQw4w9WgXcQ", list: null, start: null });
  assert.deepEqual(ytMaal("https://youtu.be/dQw4w9WgXcQ"), { video: "dQw4w9WgXcQ", list: null, start: null });
  assert.deepEqual(ytMaal("https://www.youtube.com/shorts/dQw4w9WgXcQ"), { video: "dQw4w9WgXcQ", list: null, start: null });
  assert.deepEqual(ytMaal("https://www.youtube.com/embed/dQw4w9WgXcQ"), { video: "dQw4w9WgXcQ", list: null, start: null });
  assert.deepEqual(ytMaal("https://music.youtube.com/watch?v=dQw4w9WgXcQ"), { video: "dQw4w9WgXcQ", list: null, start: null });
  assert.equal(ytMaal("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc123456789").list, "PLabc123456789");
});

test("ytMaal: spilleliste uten video gir list alene", () => {
  assert.deepEqual(ytMaal("https://www.youtube.com/playlist?list=PLabc123456789"), { video: null, list: "PLabc123456789", start: null });
});

test("ytMaal: søkelenker og annet gir null (åpner som før)", () => {
  // Slektstreets spor er YouTube-SØK — de kan ikke bygges inn.
  assert.equal(ytMaal("https://www.youtube.com/results?search_query=robert+johnson"), null);
  assert.equal(ytMaal("https://open.spotify.com/track/abc"), null);
  assert.equal(ytMaal("https://example.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(ytMaal("ikke en url"), null);
  assert.equal(ytMaal("javascript:alert(1)"), null);
  assert.equal(ytMaal(""), null);
});

test("ytEmbedUrl: nocookie-domenet, autoplay, og videoseries for lister", () => {
  assert.equal(
    ytEmbedUrl("https://youtu.be/dQw4w9WgXcQ"),
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0");
  assert.equal(
    ytEmbedUrl("https://www.youtube.com/playlist?list=PLabc123456789"),
    "https://www.youtube-nocookie.com/embed/videoseries?autoplay=1&rel=0&list=PLabc123456789");
  assert.equal(ytEmbedUrl("https://www.youtube.com/results?search_query=x"), null);
});

// --- Oversiktskortet (v5.36) --------------------------------------------------
// Brukerkrav 2026-09-18: hver kjøreplan åpner og slutter med et kort som viser
// innholdet gruppert etter kategori, ikke i planens rekkefølge.

test("planPosisjon: oversikt først, stoppene, oppsummering sist, ingen rundgang", () => {
  assert.deepEqual(planPosisjon(0, 3), { pos: 0, oversikt: "start" });
  assert.deepEqual(planPosisjon(1, 3), { pos: 1, stopp: 0 });
  assert.deepEqual(planPosisjon(3, 3), { pos: 3, stopp: 2 });
  assert.deepEqual(planPosisjon(4, 3), { pos: 4, oversikt: "slutt" });
  assert.deepEqual(planPosisjon(99, 3), { pos: 4, oversikt: "slutt" }, "ett trykk for mye blir stående");
  assert.deepEqual(planPosisjon(-5, 3), { pos: 0, oversikt: "start" });
  // «stopp=1» i en lenke fra før v5.36 peker fortsatt på første stopp.
  assert.equal(planPosisjon(1, 3).stopp, 0);
});

test("tellerTekst: ord på oversiktskortene, n/antall på stoppene", () => {
  assert.equal(tellerTekst(0, 12), "Oversikt");
  assert.equal(tellerTekst(1, 12), "1/12");
  assert.equal(tellerTekst(12, 12), "12/12");
  assert.equal(tellerTekst(13, 12), "Oppsummering");
});

const artister = [
  { id: "a1", name: "Elvis Presley", musicExamples: [{ label: "Hound Dog", url: "https://www.youtube.com/watch?v=abcdefghijk" }] },
  { id: "a2", name: "Chuck Berry" },
  { id: "a3", name: "Aretha Franklin" },
];
const tech = [{ id: "t1", name: "Elektrisk gitar" }];
const vis = (...v) => v.map((x) => ({ vis: x }));

test("lytteeksempelNavn: tittel og artist, eller null når videoen er ukjent", () => {
  assert.equal(lytteeksempelNavn("abcdefghijk", artister), "Hound Dog (Elvis Presley)");
  assert.equal(lytteeksempelNavn("zzzzzzzzzzz", artister), null);
  assert.equal(lytteeksempelNavn("", artister), null);
  assert.equal(lytteeksempelNavn("abcdefghijk", undefined), null);
});

test("planOversikt: grupperer etter kategori i fast rekkefølge, ikke etter planen", () => {
  const g = planOversikt(vis("tiår:1960:tech", "artist:a2", "tech:t1", "yt:abcdefghijk", "sjanger:Rock", "instrument:Gitar", "varmekart", "quiz:qapen1", "quiz:qstengt"), { artister, tech, quizNavn: (id) => (id === "qapen1" ? "Blues" : undefined) });
  assert.deepEqual(g.map((k) => k.id), ["oversikter", "sjangre", "artister", "lytteeksempler", "teknologi", "instrumenter", "tiaar", "quizer"]);
  assert.deepEqual(g.at(-1).punkter.map((p) => p.tekst), ["Blues"], "en quiz som ikke er åpnet, står ikke på oversikten");
  assert.deepEqual(OVERSIKT_KATEGORIER.map((k) => k.id), g.map((k) => k.id), "alle kategoriene er i bruk her");
  assert.equal(g.find((k) => k.id === "teknologi").punkter[0].tekst, "Elektrisk gitar");
  assert.equal(g.find((k) => k.id === "oversikter").punkter[0].tekst, "Varmekartet");
});

test("planOversikt: alfabetisk innenfor kategorien, tiårene i tidsrekkefølge", () => {
  const g = planOversikt(vis("artist:a2", "artist:a1", "artist:a3", "tiår:1970", "tiår:1950:musikk", "tiår:1950:tech", "tiår:1950"), { artister });
  assert.deepEqual(g[0].punkter.map((p) => p.tekst), ["Aretha Franklin", "Chuck Berry", "Elvis Presley"]);
  const tiaar = g.find((k) => k.id === "tiaar").punkter;
  assert.deepEqual(tiaar.map((p) => `${p.tekst} ${p.detalj}`),
    // Fanerekkefølgen innenfor tiåret (v6.07): teknologi, samfunn, musikk.
    ["1950-tallet teknologi", "1950-tallet samfunn", "1950-tallet musikk", "1970-tallet samfunn"]);
  assert.ok(tiaar.every((p) => !("sort" in p)), "sorteringsnøkkelen lekker ikke ut");
});

test("planOversikt: hvert mål én gang, og punktet peker på FØRSTE forekomst", () => {
  const g = planOversikt(vis("artist:a1", "tiår:1950", "artist:a1", "tiår:1950:society", "yt:abcdefghijk::45", "yt:abcdefghijk::130"), { artister });
  assert.deepEqual(g[0].punkter, [{ tekst: "Elvis Presley", detalj: "", stopp: 0, stoppene: [0, 2] }]);
  assert.equal(g.find((k) => k.id === "tiaar").punkter.length, 1, "uten modus og «society» er samme visning");
  // Samme video fra to ulike tidspunkt er to lyttemomenter.
  assert.deepEqual(g.find((k) => k.id === "lytteeksempler").punkter.map((p) => p.detalj), ["fra 0:45", "fra 2:10"]);
});

test("planOversikt: slettede mål og ugyldige stopp utelates, tom plan gir ingen kategorier", () => {
  const g = planOversikt(vis("artist:borte", "tech:borte", "ukjent:x", "artist:a3"), { artister, tech });
  assert.deepEqual(g.map((k) => k.id), ["artister"]);
  assert.deepEqual(g[0].punkter, [{ tekst: "Aretha Franklin", detalj: "", stopp: 3, stoppene: [3] }]);
  assert.deepEqual(planOversikt([], { artister }), []);
  assert.deepEqual(planOversikt(undefined), []);
});

test("planOversikt: kobling med nodenavn, historie og visninger får lesbare navn", () => {
  const nodeNavn = (id) => ({ blues: "Blues", rnb: "R&B" })[id];
  const g = planOversikt(vis("kobling:blues__rnb", "historie:Rock", "historie", "side:rotter", "teknologi", "himmel"), { nodeNavn });
  const tekster = (id) => g.find((k) => k.id === id).punkter.map((p) => p.tekst);
  assert.deepEqual(tekster("sjangre"), ["Blues → R&B", "Historien om Rock"]);
  assert.deepEqual(tekster("oversikter"), ["Røtter før 1910", "Sjangerhimmelen", "Sjangerhistoriene"]);
  assert.deepEqual(tekster("teknologi"), ["Teknologioversikten"]);
});

// Avspilleren og lerretet bor i DOM/CSS: lås kildeformen.
test("avspilleren bruker de virtuelle posisjonene, og planene starter på oversikten", () => {
  const spiller = kilde("presentasjon.js");
  assert.match(spiller, /const p = planPosisjon\(i, plan\.stopp\.length\);/);
  assert.match(spiller, /if \(p\.oversikt\) visOversikt\(\);/);
  assert.match(spiller, /teller\.textContent = utenSlides\(\) \? tellerUtenSlides\(stoppIdx, plan\.stopp, erPrivatStopp\) : tellerTekst\(stoppIdx, plan\.stopp\.length\);/);
  assert.doesNotMatch(kilde("visning.js"), /presentasjon=\$\{[^}]*\}&stopp=1/,
    "startlenka skal ikke hoppe over oversiktskortet");
  // Navnene i oversikten kommer fra listene, som kan lande etter planen.
  for (const side of ["landing.js", "tre-page.js"]) {
    const src = kilde(side);
    assert.match(src, /onArtists: \(\) => \{[\s\S]*?presPlanTikk\(\);[\s\S]*?\},/, `${side}: onArtists`);
    assert.match(src, /onTech: \(\) => \{[^}]*presPlanTikk\(\);/, `${side}: onTech`);
  }
});

test("lerretet: hvit bakgrunn uten uskarphet, brede kort, verktøylinja utenfor skalaen", () => {
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  const lerret = css.match(/body\.presentasjon \.modal-backdrop \{[^}]*\}/)?.[0] || "";
  assert.match(lerret, /background: var\(--bg\);/);
  assert.match(lerret, /backdrop-filter: none;/);
  assert.match(css, /body\.presentasjon \.modal-backdrop:where\(:not\(#modal-sok\)\) > \.modal:where\(:not\(\.modal-narrow, \.modal-valg, \.modal-hjelp, \.modal-verktoy\)\) \{[^}]*max-width: none;/,
    "kortene skal gå over hele bredden, med vektløse unntak");
  assert.match(css, /#pres-bar \{[^}]*font-size: 15px;/, "verktøylinja skal ikke vokse med tekstskalaen");
  assert.match(css, /html\.pres-modus \{ font-size: clamp\(/);
});

// --- «Legg til her» (v5.37) ---------------------------------------------------
// Brukerkrav 2026-09-18: en avstikker midt i fremvisningen legges inn i
// kjøreplanen der man står.

test("innsettingsIndeks: rett etter gjeldende stopp, først fra oversikten, sist fra oppsummeringen", () => {
  // Plan med 4 stopp: posisjon 0 = oversikt, 1..4 = stoppene, 5 = oppsummering.
  assert.equal(innsettingsIndeks(0, 4), 0, "fra oversikten: først i planen");
  assert.equal(innsettingsIndeks(1, 4), 1, "etter stopp 1 (indeks 0)");
  assert.equal(innsettingsIndeks(3, 4), 3, "etter stopp 3");
  assert.equal(innsettingsIndeks(4, 4), 4, "etter siste stopp: sist");
  assert.equal(innsettingsIndeks(5, 4), 4, "fra oppsummeringen: sist");
  assert.equal(innsettingsIndeks(99, 4), 4);
  assert.equal(innsettingsIndeks(0, 0), 0, "tom plan: blir første stopp");
  // Det nye stoppet står alltid på posisjon indeks + 1.
  const i = innsettingsIndeks(2, 4);
  assert.equal(planPosisjon(i + 1, 5).stopp, i);
});

test("medStoppSattInn: setter inn på plass, rører ikke inndata, kaster for ukjent plan", () => {
  const planer = {
    p1: { tittel: "Uke 39", laget: "", stopp: [{ vis: "artist:a" }, { vis: "artist:b" }] },
    p2: { tittel: "Annen", laget: "", stopp: [{ vis: "tiår:1950" }] },
  };
  const kopi = JSON.parse(JSON.stringify(planer));
  const ut = medStoppSattInn(planer, "p1", 1, { vis: "yt:abcdefghijk", nivaa: 2 });
  assert.deepEqual(ut.p1.stopp.map((x) => x.vis), ["artist:a", "yt:abcdefghijk", "artist:b"]);
  assert.equal(ut.p1.stopp[1].nivaa, 2, "detaljnivået følger med");
  assert.deepEqual(planer, kopi, "inndata er urørt");
  assert.equal(ut.p2, planer.p2, "de andre planene står som de var");
  assert.equal(ut.p1.tittel, "Uke 39");
  assert.deepEqual(medStoppSattInn(planer, "p1", 99, { vis: "x" }).p1.stopp.at(-1), { vis: "x" }, "klemmes til slutten");
  assert.deepEqual(medStoppSattInn(planer, "p1", -3, { vis: "x" }).p1.stopp[0], { vis: "x" }, "klemmes til starten");
  assert.throws(() => medStoppSattInn(planer, "borte", 0, { vis: "x" }), /finnes ikke lenger/);
});

test("«Legg til her»: knappen kun for lærerøkter, lagring på ferske planer, lokal kopi først", () => {
  const spiller = kilde("presentasjon.js");
  assert.match(spiller, /knapp\.hidden = !\(erLaerer && plan\);/, "skjult uten lærerøkt og plan");
  // v5.96: lærerøkta styrer også Visning-kortet i huben (oppdaterHubKort).
  assert.match(spiller, /onAuthChange\(\(user\) => \{ erLaererKonto = erLaererBruker\(user\); erLaerer = erLaererKonto && !gjennomgang; oppdaterLeggTil\(\); oppdaterHubKort\(\); notaterEndret\(\); paminnelserAuthEndret\(\); sikkerhetskopier\(\); \}\);/);
  assert.match(spiller, /const indeks = innsettingsIndeks\(stoppIdx, plan\.stopp\.length\);/);
  assert.match(spiller, /const stopp = \{ vis, nivaa \};/, "stoppet lagres med detaljnivået som vises");
  assert.match(spiller, /plan = await settInnStopp\(planId, indeks, stopp\);/);
  assert.match(spiller, /stoppIdx = indeks \+ 1;/, "det nye stoppet blir posisjonen");
  const meny = kilde("plan-meny.js");
  assert.match(meny, /const planer = medStoppSattInn\(planerNaa\(\), planId, indeks, stopp\);/,
    "lagringen bygger på de ferskeste planene i state, ikke avspillerens kopi");
  assert.match(meny, /erLaerer = erLaererBruker\(user\);/, "menyen og knappen deler lærersjekken");
});

// --- Hurtigtastene (v5.38, brukerens utvalg 2026-09-18) -----------------------

const tast = (key, ekstra = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...ekstra });

test("presTast: kjøreplan-tastene virker bare når en plan spilles", () => {
  const medPlan = { plan: true };
  assert.equal(presTast(tast("Home"), medPlan), "oversikt");
  assert.equal(presTast(tast("End"), medPlan), "oppsummering");
  assert.equal(presTast(tast("t"), medPlan), "tilStoppet");
  assert.equal(presTast(tast("T"), medPlan), "tilStoppet");
  assert.equal(presTast(tast("+"), medPlan), "leggTil");
  // v5.95 (brukerønske 2026-10-01): opp og ned blar i stoppene.
  assert.equal(presTast(tast("ArrowUp"), medPlan), "neste");
  assert.equal(presTast(tast("ArrowDown"), medPlan), "forrige");
  for (const k of ["Home", "End", "t", "+", "ArrowUp", "ArrowDown", "PageDown"]) {
    assert.equal(presTast(tast(k), { plan: false }), null, `${k} uten plan (opp og ned scroller)`);
  }
});

test("presTast: visningstastene virker i all presentasjon", () => {
  assert.equal(presTast(tast("f")), "fullskjerm");
  assert.equal(presTast(tast("F")), "fullskjerm");
  assert.equal(presTast(tast("h")), null, "H er ledig igjen (v5.84)");
  assert.equal(presTast(tast("a")), "skala");
  assert.equal(presTast(tast("b")), "svart");
  assert.equal(presTast(tast(".")), "svart", "klikkernes svart-skjerm-knapp");
  assert.equal(presTast(tast("?", { shiftKey: true })), "hjelp", "? krever Shift på de fleste tastatur");
  assert.equal(presTast(tast("2")), "nivaa2");
  // v6.49 (brukerønske 2026-10-06): komma åpner innstillingene, X avslutter.
  assert.equal(presTast(tast(",")), "innstillinger");
  assert.equal(presTast(tast("x")), "avslutt");
  assert.equal(presTast(tast("X")), "avslutt");
  assert.equal(presTast(tast("z")), null);
});

test("presTast: aldri i skrivefelt eller med modifikator, unntatt klikkernes PageUp/PageDown", () => {
  const felt = { plan: true, iSkrivefelt: true };
  for (const k of ["f", "a", "b", "?", "t", "+", "n", "Home", "End", "ArrowRight", "1"]) {
    assert.equal(presTast(tast(k), felt), null, `${k} i skrivefelt`);
  }
  assert.equal(presTast(tast("PageDown"), felt), "neste");
  assert.equal(presTast(tast("PageUp"), felt), "forrige");
  for (const mod of ["ctrlKey", "metaKey", "altKey"]) {
    assert.equal(presTast(tast("f", { [mod]: true }), { plan: true }), null, `${mod}+F tilhører nettleseren`);
    assert.equal(presTast(tast("PageDown", { [mod]: true }), { plan: true }), null);
  }
});

test("presTast: av/på-tastene reagerer ikke på auto-gjentak, blaingen gjør det", () => {
  const holdt = (k) => presTast(tast(k, { repeat: true }), { plan: true });
  for (const k of ["f", "a", "b", ".", "?", "t", "+", "n", ",", "x"]) assert.equal(holdt(k), null, k);
  assert.equal(holdt("ArrowUp"), "neste");
  assert.equal(holdt("ArrowLeft"), "sideTilbake");
  assert.equal(holdt("2"), "nivaa2");
});

// v5.93 (brukerønske 2026-09-29): M skjuler og viser menyen nede til høyre.
// Tastene lyttes på dokumentet, så de virker også mens den er skjult.
test("presTast: M veksler menyen, som de andre av/på-tastene", () => {
  assert.equal(presTast(tast("m")), "meny");
  assert.equal(presTast(tast("M", { shiftKey: true })), "meny");
  assert.equal(presTast(tast("m"), { plan: true }), "meny", "også når en kjøreplan spilles");
  assert.equal(presTast(tast("m", { repeat: true })), null, "en holdt tast blinker ikke");
  assert.equal(presTast(tast("m"), { iSkrivefelt: true }), null, "aldri i skrivefelt");
  assert.equal(presTast(tast("m", { metaKey: true })), null, "Cmd+M tilhører systemet");
  assert.ok(PRES_TASTER.some((g) => g.rader.some((r) => r.taster.includes("M"))), "står i oversikten (?)");
  const spiller = kilde("presentasjon.js");
  assert.match(spiller, /case "meny": return settMenySkjult\(!document\.body\.classList\.contains\("pres-meny-skjult"\)\);/);
  assert.match(spiller, /settMenySkjult\(les\(LAGRING\.menySkjult\) === "1"\);/, "huskes over sidebytter");
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.presentasjon\.pres-meny-skjult #pres-bar \{ display: none; \}/);
});

test("utskrift- og visningssymbolene står ikke på lerretet (v5.93)", () => {
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.presentasjon :is\(\.modal-head \.utskrift-ta-med, \.modal-head \.modal-lenke, \.modal-head \.modal-lenke-meny, \.kort-utskrift, \.kort-pluss, #btn-utskrift-liste\) \{ display: none !important; \}/);
});

test("presTast: mellomrom og K spiller og pauser, men bare når lytteeksempelet ligger øverst (funn 10)", () => {
  assert.equal(presTast(tast(" "), { video: true }), "spill");
  assert.equal(presTast(tast("k"), { video: true }), "spill");
  assert.equal(presTast(tast("K"), { video: true, plan: true }), "spill");
  assert.equal(presTast(tast(" ")), null, "uten video: mellomrom ruller siden som før");
  assert.equal(presTast(tast("k")), null);
  assert.equal(presTast(tast(" "), { video: true, iSkrivefelt: true }), null, "aldri i skrivefelt");
  assert.equal(presTast(tast(" ", { repeat: true }), { video: true }), null, "en holdt tast veksler ikke fram og tilbake");
});

test("samleTast: + legger til, Ctrl/Cmd+Z angrer, aldri i skrivefelt", () => {
  assert.equal(samleTast(tast("+")), "leggTil");
  assert.equal(samleTast(tast("z", { ctrlKey: true })), "angre");
  assert.equal(samleTast(tast("Z", { metaKey: true })), "angre");
  assert.equal(samleTast(tast("z", { ctrlKey: true, shiftKey: true })), null, "Ctrl+Shift+Z er «gjør om»");
  assert.equal(samleTast(tast("z")), null);
  assert.equal(samleTast(tast("+", { repeat: true })), null);
  assert.equal(samleTast(tast("z", { ctrlKey: true, repeat: true })), null, "en holdt Cmd/Ctrl+Z angrer bare én gang (audit v5.42 funn 27)");
  assert.equal(samleTast(tast("Z", { metaKey: true, repeat: true })), null);
  assert.equal(samleTast(tast("+"), { iSkrivefelt: true }), null);
  assert.equal(samleTast(tast("z", { ctrlKey: true }), { iSkrivefelt: true }), null, "feltets egen angre");
});

test("presTast: N åpner «Navn fra timen» utenfor skrivefelt (v5.82, N fra v5.83)", () => {
  const tast = (key, mods = {}) => ({ key, altKey: false, ctrlKey: false, metaKey: false, repeat: false, ...mods });
  assert.equal(presTast(tast("n")), "timeliste");
  assert.equal(presTast(tast("N")), "timeliste");
  assert.equal(presTast(tast("n"), { iSkrivefelt: true }), null, "i panelets egne felt skrives bokstaven");
  assert.equal(presTast(tast("n", { metaKey: true })), null);
  assert.equal(presTast(tast("n", { repeat: true })), null, "en holdt tast blinker ikke panelet av og på");
  assert.equal(presTast(tast("l")), null, "L er lytteeksempelet (yt-spiller.js), ikke navnelista");
  const rad = PRES_TASTER.flatMap((g) => g.rader).find((r) => r.taster.includes("N"));
  assert.ok(rad?.laerer, "oversikten viser N bare for læreren");
  const lytt = PRES_TASTER.flatMap((g) => g.rader).find((r) => r.taster.includes("L"));
  assert.match(lytt?.hva || "", /lytteeksempel/i);
});

test("PRES_TASTER: hver tast i oversikten har en handling i presTast", () => {
  // Søket og Esc bor andre steder (vis-lenke og modalene); resten skal
  // presTast kjenne, ellers lover oversikten noe som ikke virker.
  // Søket (S) og lytteeksempelet (L) virker i hele appen (vis-lenke og
  // yt-spiller), Esc i modalene; resten skal presTast kjenne.
  const andreSteder = new Set(["S", "L", "Esc"]);
  const navn = { "→": "ArrowRight", "←": "ArrowLeft", "↑": "ArrowUp", "↓": "ArrowDown", "Mellomrom": " " };
  for (const g of PRES_TASTER) {
    for (const r of g.rader) {
      for (const t of r.taster) {
        if (andreSteder.has(t)) continue;
        assert.ok(presTast(tast(navn[t] || t), { plan: true, video: true }), `«${t}» (${r.hva}) mangler i presTast`);
      }
    }
  }
  assert.ok(PRES_TASTER.find((g) => g.gruppe === "Kjøreplan").plan, "kjøreplan-gruppa vises bare med plan");
});

test("tastene er koblet: én felles lytter, svart skjerm i capture, samleøkt etter presentasjonen, Ctrl/Cmd+S i editoren", () => {
  const spiller = kilde("presentasjon.js");
  assert.match(spiller, /const h = presTast\(e, \{\n\s*plan: !!plan,\n\s*iSkrivefelt: erSkrivefelt\(document\.activeElement\),\n\s*tomtFelt: erTomtLinjefelt\(document\.activeElement\),\n\s*video: topOpenModal\(\)\?\.id === "modal-yt",\n\s*\}\);/);
  assert.match(spiller, /case "spill": return veksleYtAvspilling\(\);/);
  assert.match(spiller, /case "oppsummering": return gaTilStopp\(plan\.stopp\.length \+ 1\);/);
  assert.doesNotMatch(spiller, /function wirePlanTaster/, "den gamle pil-lytteren er erstattet");
  assert.match(spiller, /e\.stopPropagation\(\);\n\s*vekslSvart\(\);\n\s*\}, true\);/, "Esc skal hente bildet, ikke lukke kortet bak");
  assert.match(spiller, /if \(!erLaerer \|\| !plan \|\| !vis/, "tasten + har samme lærervakt som knappen");
  const samle = kilde("plan-innsamling.js");
  assert.match(samle, /window\.addEventListener\("keydown", \(e\) => \{\n\s*if \(!økt \|\| e\.defaultPrevented\) return;/,
    "samleøkta lytter på window og viker for en kjøreplan i samme fane");
  const editor = kilde("visning.js");
  assert.match(editor, /if \(!kladd \|\| !m\.classList\.contains\("open"\)\) return;\n\s*e\.preventDefault\(\);\n\s*lagre\(\);/);
});

// --- Brukerens finpuss 2026-09-19 (v5.39) -------------------------------------

test("metaRader: «Instrument: …» og «Sjanger: …» som egne rader, med samme knapper som før", () => {
  const html = metaRader({ instrument: "Vokal", mainGenre: ["Blues"], subGenre: [] });
  assert.match(html, /<span class="meta-etikett">Instrument:<\/span> <button class="tag tag-instrument" data-instrument="Vokal">Vokal<\/button>/);
  assert.match(html, /<span class="meta-etikett">Sjanger:<\/span> <button class="tag tag-sjanger" data-sjanger="Blues">Blues<\/button>/);
  assert.equal((html.match(/class="meta-rad"/g) || []).length, 2, "tom undersjanger-liste gir ingen rad");
  assert.ok(html.indexOf("Instrument:") < html.indexOf("Sjanger:"), "instrumentet først, som før");
  // Flertall og komma mellom flere verdier; undersjangre på egen rad.
  const flere = metaRader({ mainGenre: ["Blues", "Rock"], subGenre: ["Delta blues", "Chicago blues"] });
  assert.match(flere, /Sjangre:<\/span> <button[^>]*>Blues<\/button><span class="meta-skille">, <\/span><button[^>]*>Rock<\/button>/);
  assert.match(flere, /Undersjangre:<\/span>/);
  assert.doesNotMatch(flere, /Instrument/, "uten instrument ingen instrumentrad");
  // Escaping og tomme artister.
  assert.match(metaRader({ mainGenre: ['R&B "x"'] }), /data-sjanger="R&amp;B &quot;x&quot;"/);
  assert.equal(metaRader({}), "");
  assert.equal(metaRader(null), "");
});

test("finpussen er koblet: rader på artistkortet, skalerende tidslinje, kort side om side, kino for lytteeksempler", () => {
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  // Utenfor presentasjonen skal studentenes bobler se ut som før.
  assert.match(css, /\.meta-rad \{ display: contents; \}/);
  assert.match(css, /\.meta-etikett, \.meta-skille \{ display: none; \}/);
  assert.match(kilde("ui.js"), /sekt\("tags", `<div class="meta" style="margin-bottom:12px">\$\{prioMerkeHtml\(a\)\}\$\{metaRader\(a\)\}<\/div>`\)/);
  // Årstallsraden følger skriften: fast px-høyde lot tallene falle ned i sporet.
  const akse = css.match(/\.ai-axis \{[^}]*\}/)?.[0] || "";
  assert.match(akse, /height: 1\.3em;/);
  assert.doesNotMatch(akse, /height: \d+px/);
  assert.match(css, /\.ai-track \{[^}]*height: 0\.75rem;/);
  // v6.55 (brukerønske 2026-10-07): «Rediger pensumet» er borte fra Oversikten.
  // Sjangertre-editoren åpnes fra sin egen flis under Innhold. Regelen for de
  // små kortene der (.dash-grid--smale) ble fjernet som død CSS i v7.03.
  assert.doesNotMatch(css, /\.dash-grid--smale/);
  const laererHtml = readFileSync(new URL("../../teacher.html", import.meta.url), "utf8");
  assert.doesNotMatch(laererHtml, /id="btn-t-sjangertre"|Rediger pensumet<\/div>/);
  assert.match(laererHtml, /id="btn-t-inn-sjangertre"/);
  assert.match(laererHtml, /<span class="laerer-flis-tittel">Oversikt<\/span>/);
  // Lytteeksempler i kinovisning som standard i presentasjonen; egen
  // fullskjerm bare når siden ikke alt er i fullskjerm, og den forlates ved lukking.
  const spiller = kilde("yt-spiller.js");
  assert.match(spiller, /settKino\(m, erPresentasjon\(\)\);/);
  // Fullskjerm for HELE siden, ikke modalen (audit v5.42 funn 11 og 21), og
  // utgangen venter ett tikk, så neste lytteeksempel beholder den.
  assert.match(spiller, /const side = document\.documentElement;\n\s*if \(paa && !document\.fullscreenElement && side\.requestFullscreen\)/);
  assert.match(spiller, /if \(!egenFullskjerm \|\| erKino\(m\)\) return;/);
  assert.match(spiller, /onError: \(e\) => \{\n\s*if \(koeFeil\(e\?\.data\)\) return;\n\s*if \(!\[100, 101, 150, 153\]\.includes\(e\?\.data\)\) return;/, "funn 36");
  assert.match(spiller, /document\.activeElement\?\.id === "yt-iframe"/, "funn 10: fokus tilbake fra iframen");
  assert.match(spiller, /function lukkSpiller\(\) \{\n\s*const m = document\.getElementById\("modal-yt"\);\n\s*if \(m\) forlatEgenFullskjerm\(m\);/);
  assert.match(css, /body\.presentasjon #modal-yt\.yt-kino > \.modal\.modal-yt-boks \{[^}]*max-width: none;/);
});

// --- Artistkortets lerret (v5.40, brukerens oppsett 2026-09-19) ----------------

test("artistPlassering: tidslinja øverst, bilde og beslektede til høyre, resten til venstre", () => {
  assert.equal(artistPlassering("stripe"), "topp", "innflytelseslinja over bildet");
  assert.equal(artistPlassering("bilde"), "hoyre");
  assert.equal(artistPlassering("beslektede"), "hoyre", "beslektede artister under bildet");
  for (const id of ["fakta", "tags", "beskrivelse", "verk", "lytte", "kilder"]) {
    assert.equal(artistPlassering(id), "venstre", id);
  }
  assert.equal(artistPlassering("noe-nytt"), "venstre", "ukjente seksjoner i tekstspalta");
  // Alle artistkortets seksjoner har en plass.
  for (const { id } of FLATER.artist) assert.ok(["topp", "hoyre", "venstre"].includes(artistPlassering(id)));
});

test("lerretet bygges før nivået settes, og ryddes etterpå", () => {
  const spiller = kilde("presentasjon.js");
  const kroppen = spiller.slice(spiller.indexOf("function brukNivaaPaa("), spiller.indexOf("function brukNivaa()"));
  assert.ok(kroppen.indexOf("ordneArtistLerret(modal)") < kroppen.indexOf('querySelectorAll("[data-sekt]")'),
    "skillelinja må finnes før synligheten regnes ut");
  assert.ok(kroppen.indexOf("ryddArtistLerret(modal)") > kroppen.indexOf('querySelectorAll("[data-fakta]")'));
  const modul = kilde("pres-artist.js");
  assert.match(modul, /if \(!modal \|\| modal\.querySelector\("\.pres-artist"\)\) return;/, "idempotent mot observatøren");
  assert.match(modul, /if \(s\.dataset\.sekt === "tags"\) venstre\.appendChild\(lag\("hr", "pres-linje"\)\);/);
  assert.doesNotMatch(modul, /from "\.\/(store|ui|explore-context)\.js/, "modulen skal kunne lastes uten Firebase");
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.presentasjon \.pres-artist-spalter \{\n\s*display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 42%\);/);
  assert.doesNotMatch(css, /float: right; width: 42%; max-width: 42%;/, "flytebildet fra v5.30 er erstattet av spaltene");
});

// --- Sjangerkortets lerret (v5.89, brukerønske 2026-09-29) -------------------

test("sjangernivåene: navnelista med artister fra nivå 2, også på nivå 3", () => {
  for (const harPunkter of [true, false]) {
    assert.equal(erSynlig("sjanger", "artister", 1, {}, { harPunkter }), false, "ikke på Overskrift");
    assert.equal(erSynlig("sjanger", "artister", 2, {}, { harPunkter }), true, "ved siden av punktene");
    assert.equal(erSynlig("sjanger", "artister", 3, {}, { harPunkter }), true, "ved siden av beskrivelsen");
  }
  // Punktene står fortsatt på nivå 2, nå med lista ved siden av.
  assert.equal(erSynlig("sjanger", "punkter", 2, {}, { harPunkter: true }), true);
  assert.ok(FLATER.sjanger.some((f) => f.id === "artister"), "valgbar i tannhjulpanelet");
});

test("sjangerPlassering: varmestripa og epoken øverst, navnelista til høyre, resten til venstre", () => {
  assert.equal(sjangerPlassering("stripe"), "topp");
  // v5.91: epokelinja er bildetekst under stripa, så punktene og «Artister»
  // begynner på samme linje (brukerønske 2026-09-29).
  assert.equal(sjangerPlassering("era"), "topp");
  assert.equal(sjangerPlassering("artister"), "hoyre");
  for (const id of ["punkter", "beskrivelse", "lytt", "relasjoner", "kilder"]) {
    assert.equal(sjangerPlassering(id), "venstre", id);
  }
  assert.equal(sjangerPlassering("noe-nytt"), "venstre", "ukjente seksjoner i tekstspalta");
});

test("sjangerkortet: samme utvalg som «Artister»-knappen, spaltene bygges før nivået settes", () => {
  const gen = kilde("genealogy.js");
  assert.match(gen, /const iSjangeren = n\.g \? artistsInGenre\(artists, n\.l\) : \[\];/,
    "samme funksjon og samme etikett som knappen (showArtistsForSjanger)");
  assert.match(kilde("explore-context.js"), /artistsInGenre\(getState\(\)\.artists, label\)/);
  assert.match(gen, /\$\{sekt\("artister", artisterHtml\)\}/);
  const spiller = kilde("presentasjon.js");
  const kroppen = spiller.slice(spiller.indexOf("function brukNivaaPaa("), spiller.indexOf("function brukNivaa()"));
  assert.ok(kroppen.indexOf("ordneSjangerLerret(modal)") > -1 &&
    kroppen.indexOf("ordneSjangerLerret(modal)") < kroppen.indexOf('querySelectorAll("[data-sekt]")'));
  const modul = kilde("pres-sjanger.js");
  assert.match(modul, /if \(!modal \|\| modal\.querySelector\("\.pres-sjanger"\)\) return;/, "idempotent mot observatøren");
  assert.match(modul, /kropp\.insertBefore\(lerret, forste\);/, "knapperaden blir stående under spaltene");
  assert.doesNotMatch(modul, /from "\.\/(store|ui|explore-context)\.js/, "modulen skal kunne lastes uten Firebase");
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.presentasjon \.pres-sjanger-spalter \{\n\s*display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 24%\);/);
  // v5.90: sidespalta i sjangerens farge, med mørk nyanse på overskriften (kontrast).
  assert.match(gen, /class="sj-artister" style="--sj-farge:\$\{escapeHtml\(nodeColor\(n\)\)\}"/);
  assert.match(css, /\.sj-artister \.related-head \{[^}]*color: color-mix\(in srgb, var\(--sj-farge, var\(--muted\)\) 70%, black\);/);
  // v6.05 (strukturgjennomgangen K4): lista står i appen også, i samme spalter.
  assert.doesNotMatch(css, /body:not\(\.presentasjon\) #modal-sjanger \[data-sekt="artister"\]/, "lista skjules ikke lenger i appen");
  assert.match(css, /\n\.pres-sjanger-spalter \{ display: grid;/, "spaltene gjelder utenfor presentasjonen også");
  assert.match(gen, /ordneSjangerLerret\(modal\);\n\s*wireAllLinks\(mBody, lc\);/, "showSjangerInfo bygger spaltene selv");
});

test("slektskapslinjene: sjangrene er lenker, og linjene får luft over seg på lerretet", () => {
  // v5.92 (brukerønske 2026-09-29): ren tekst siden v1.39, nå samme lenke som
  // sjangernavnene i beskrivelsene, koblet av wireAllLinks til onMainGenreClick.
  const gen = kilde("genealogy.js");
  assert.match(gen, /`<a class="genre-link" data-genre="\$\{escapeHtml\(node\.l\)\}" tabindex="0" role="button">\$\{navn\}<\/a>`/);
  // v6.08 (K2): hvert navn kan få en «les om koblingen»-knapp etter seg.
  assert.match(gen, /const inf = n\.p\.map\(\(p\) => sjLenke\(map\[p\], p\) \+ koblingKnapp\(p, n\.id\)\)\.join\(", "\);/);
  assert.match(gen, /const grewInto = GENEALOGY\.filter\(\(x\) => x\.p\.includes\(n\.id\)\)\.map\(\(x\) => sjLenke\(x\) \+ koblingKnapp\(n\.id, x\.id\)\)\.join\(", "\);/);
  assert.match(gen, /const visKoblinger = !SKJUL_I_STUDENTVISNING\.koblingsbeskrivelser \|\| !!onEdit;/, "skjult for studentene til koblingene er godkjent");
  assert.match(kilde("linkify.js"), /container\.querySelectorAll\("\.genre-link\[data-genre\]"\)/, "wireAllLinks kobler dem");
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.presentasjon \.pres-sjanger-venstre > \[data-sekt\]:not\(\[hidden\]\) ~ \[data-sekt="relasjoner"\] > :first-child \{ margin-top: 1\.6rem; \}/);
});

// --- Visning-vinduet bak presentasjonsikonet (v5.41) --------------------------
// Brukerkrav 2026-09-19: alt som har med visning å gjøre, under ikonet.

test("ikonet er én lenke på alle fire sidene, og åpner vinduet der modulen finnes", () => {
  const html = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
  for (const side of ["index.html", "tre.html", "teacher.html", "student.html"]) {
    assert.match(html(side), /<a href="index\.html\?visning=1" class="nav-icon" data-visning title="Visning" aria-label="Visning">/, side);
    assert.doesNotMatch(html(side), /href="index\.html\?presentasjon=1"/, `${side}: den gamle lenka`);
  }
  for (const f of ["landing.js", "tre-page.js", "teacher.js"]) {
    assert.match(kilde(f), /initVisning\(\);/, `${f} kobler ikonet`);
    assert.match(kilde(f), /visningTikk\(\);/, `${f} holder lista fersk`);
  }
  const vis = kilde("visning.js");
  assert.match(vis, /document\.querySelectorAll\("\[data-visning\]"\)\.forEach/);
  assert.match(vis, /get\("visning"\)/, "?visning=1 åpner vinduet ved lasting (fra skjemasiden)");
});

test("kjøreplanene er flyttet fra lærerens Oversikt inn i vinduet", () => {
  const laerer = readFileSync(new URL("../../teacher.html", import.meta.url), "utf8");
  assert.doesNotMatch(laerer, /btn-t-kjoreplaner/, "kortet i Oversikt er borte");
  assert.doesNotMatch(laerer, /id="modal-presentasjoner"/, "den gamle editoren er borte");
  const vis = kilde("visning.js");
  for (const del of ['id="vis-fri"', 'id="vis-avslutt"', 'id="pres-adm-liste"', 'id="pres-adm-rediger"', 'class="modal modal-wide modal-verktoy"']) {
    assert.ok(vis.includes(del), `vinduet mangler ${del}`);
  }
  // Redigeringsknappene bare i lærerøkter; Spill av for alle.
  // Fra v7.25 står Spill av (alle), Rediger, Legg til (bygg på) og Slett som
  // ikoner på raden, og resten i menyen (bare for læreren): Ta opp, Dupliser,
  // Til utskrift, referansen og deling.
  const rad = vis.slice(vis.indexOf("const rad = ([id, p]"), vis.indexOf("// Gruppene (v7.15) står først"));
  const ikoner = ["data-pres-spill", "data-pres-rediger", "data-pres-bygg-ferdig", "data-pres-bygg=", "data-pres-slett", "data-plan-meny"].map((a) => rad.indexOf(a));
  assert.ok(ikoner.every((x, i) => x > 0 && (i === 0 || x > ikoner[i - 1])), `ikonene i rekkefølge: ${ikoner}`);
  assert.match(rad, /ikonKnapp\(`data-pres-bygg-ferdig="1" aria-pressed="true"`, LEGG_TIL_SVG, "Ferdig med å legge til i planen", \{ klasse: "vis-ikon-paa" \}\)/);
  const meny = vis.slice(vis.indexOf("function planMenyHtml("), vis.indexOf("function gruppeMenyHtml("));
  const rekke = ["data-pres-samle", "data-pres-dupliser", "data-pres-utskrift", "data-pres-referanse", "data-pres-del-valg"].map((a) => meny.indexOf(a));
  assert.ok(rekke.every((x, i) => x > 0 && (i === 0 || x > rekke[i - 1])), `menyen i rekkefølge: ${rekke}`);
  for (const ute of ["data-pres-rediger", "data-pres-bygg", "data-pres-slett"]) assert.ok(!meny.includes(ute), `${ute} står på raden, ikke i menyen`);
  assert.match(vis, /erLaerer = erLaererBruker\(user\);/);
  // Ærlig lagring: kladden beholdes når skrivingen feiler.
  assert.match(vis, /if \(!\(await vakt\(savePlan\(kladd\.id, plan\)\)\)\) return;   \/\/ kladden beholdes/);
  assert.doesNotMatch(vis, /guardTeacherAction\(/, "lærersidens guard svelget feilen");
  assert.doesNotMatch(vis, /from "\.\/teacher-state\.js/, "modulen skal virke utenfor lærersiden");
});

test("fri visning etter en kjøreplan starter uten den gamle planen", () => {
  const spiller = kilde("presentasjon.js");
  assert.match(spiller, /\} else \{\n(\s*\/\/[^\n]*\n)*\s*for \(const k of \[LAGRING\.plan, LAGRING\.stopp, LAGRING\.gjennomgang\]\) \{ try \{ sessionStorage\.removeItem\(k\); \} catch \(e\) \{\} \}/);
  assert.match(spiller, /export function aktivPlanId\(\)/);
  assert.match(spiller, /export (async )?function avsluttPresentasjon\(\)/);   // async fra v6.10 («Lagre som time»)
});

// ---------------------------------------------------------------------------
//  v5.74: spillelister av flere videoer, og «husk visningen på dette stoppet»
// ---------------------------------------------------------------------------
import { ytSpillelisteUrl, YT_LISTE_MAKS, medStoppOppdatert, ytSpillelisteIder, finnLytteeksempel } from "../../js/visning/presentasjon-modell.js";

test("ytSpillelisteUrl: én lenke per 50 videoer, duplikater og ugyldige ut", () => {
  assert.equal(YT_LISTE_MAKS, 50);
  assert.deepEqual(ytSpillelisteUrl([]), []);
  assert.deepEqual(ytSpillelisteUrl(["dQw4w9WgXcQ", "dQw4w9WgXcQ", "GtDlZdhHRCI", "x", null]),
    ["https://www.youtube.com/watch_videos?video_ids=dQw4w9WgXcQ,GtDlZdhHRCI"]);
  const mange = Array.from({ length: 60 }, (_, i) => `video${String(i).padStart(5, "0")}`);
  const lenker = ytSpillelisteUrl(mange);
  assert.equal(lenker.length, 2);
  assert.equal(lenker[0].split(",").length, 50);
  assert.equal(lenker[1].split(",").length, 10);
});

test("ytEmbedUrl: en kø av videoer blir playlist-parameteret, aldri sammen med en ekte liste", () => {
  const u = ytEmbedUrl("https://youtu.be/dQw4w9WgXcQ", { kø: ["GtDlZdhHRCI", "dQw4w9WgXcQ", "-SBmury81Ws", "x"] });
  assert.match(u, /[?&]playlist=dQw4w9WgXcQ%2CGtDlZdhHRCI%2C-SBmury81Ws(&|$)/, "hovedvideoen først (YouTube spiller bare playlist), ingen dubletter eller ugyldige ID-er");
  assert.doesNotMatch(ytEmbedUrl("https://youtu.be/dQw4w9WgXcQ"), /playlist=/);
  assert.doesNotMatch(ytEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc123456789", { kø: ["GtDlZdhHRCI"] }), /playlist=/);
});

test("medStoppOppdatert: nivå og unntak på ett stopp, tomt unntak fjerner, inndata røres ikke", () => {
  const planer = { p1: { tittel: "T", laget: "", stopp: [{ vis: "artist:a" }, { vis: "artist:b", nivaa: 1, unntak: { "artist.verk": true } }] } };
  const ny = medStoppOppdatert(planer, "p1", 0, { nivaa: 2, unntak: { "artist.bilde": false } });
  assert.deepEqual(ny.p1.stopp[0], { vis: "artist:a", nivaa: 2, unntak: { "artist.bilde": false } });
  assert.deepEqual(ny.p1.stopp[1], planer.p1.stopp[1], "de andre stoppene står");
  assert.deepEqual(planer.p1.stopp[0], { vis: "artist:a" }, "inndata urørt");
  const uten = medStoppOppdatert(planer, "p1", 1, { unntak: {} });
  assert.deepEqual(uten.p1.stopp[1], { vis: "artist:b", nivaa: 1 }, "tomt unntak fjerner feltet, nivået beholdes");
  const bareNivaa = medStoppOppdatert(planer, "p1", 1, { nivaa: 3 });
  assert.deepEqual(bareNivaa.p1.stopp[1], { vis: "artist:b", nivaa: 3, unntak: { "artist.verk": true } });
  assert.throws(() => medStoppOppdatert(planer, "nope", 0, {}));
  assert.throws(() => medStoppOppdatert(planer, "p1", 5, {}));
});

// --- Spilleren i hele appen (v5.77, brukerbestilling 2026-09-27) --------------

test("ytSpillelisteIder leser watch_videos-lenker, og bare dem", () => {
  assert.deepEqual(ytSpillelisteIder("https://www.youtube.com/watch_videos?video_ids=GtDlZdhHRCI,-SBmury81Ws,GtDlZdhHRCI"), ["GtDlZdhHRCI", "-SBmury81Ws"], "hver id én gang");
  assert.deepEqual(ytSpillelisteIder(ytSpillelisteUrl(["GtDlZdhHRCI", "-SBmury81Ws"])[0]), ["GtDlZdhHRCI", "-SBmury81Ws"], "rundtur med ytSpillelisteUrl");
  assert.equal(ytSpillelisteIder("https://www.youtube.com/watch?v=GtDlZdhHRCI"), null, "en vanlig video er ikke en kø");
  assert.equal(ytSpillelisteIder("https://www.youtube.com/watch_videos?video_ids=x"), null, "ugyldige id-er gir ingen kø");
  assert.equal(ytSpillelisteIder("https://example.com/watch_videos?video_ids=GtDlZdhHRCI"), null);
  assert.equal(ytSpillelisteIder("ikke en url"), null);
});

test("finnLytteeksempel gir artist, etikett og lenke; lytteeksempelNavn bygger på den", () => {
  const artister = [
    { id: "a", name: "Muddy Waters", musicExamples: [{ label: "Got My Mojo Working", url: "https://www.youtube.com/watch?v=-SBmury81Ws", year: 1957 }] },
    { id: "b", name: "Uten etikett", musicExamples: [{ url: "https://youtu.be/GtDlZdhHRCI" }] },
  ];
  assert.deepEqual(finnLytteeksempel("-SBmury81Ws", artister),
    { artist: "Muddy Waters", artistId: "a", label: "Got My Mojo Working", url: "https://www.youtube.com/watch?v=-SBmury81Ws", year: 1957, performanceYear: null });
  assert.equal(finnLytteeksempel("GtDlZdhHRCI", artister).label, "Lytteeksempel");
  assert.equal(finnLytteeksempel("finnesikke1", artister), null);
  assert.equal(finnLytteeksempel(null, artister), null);
  assert.equal(lytteeksempelNavn("-SBmury81Ws", artister), "Got My Mojo Working (Muddy Waters)");
});

test("spilleren fanger YouTube-lenkene i hele appen, med reserve for sperrede videoer (v5.77)", () => {
  const spiller = kilde("yt-spiller.js");
  // Én lytter, alltid på, koblet av sidenes oppstart.
  assert.match(spiller, /export function initYtSpiller\(\) \{\n\s*if \(koblet\) return;/);
  assert.doesNotMatch(spiller, /registrerYtIntercept/, "betingelsene fra v5.28 er borte");
  for (const side of ["landing.js", "tre-page.js", "teacher.js"]) {
    assert.match(kilde(side), /\n\s*initYtSpiller\(\);/, `${side} kobler spilleren`);
  }
  for (const f of ["presentasjon.js", "plan-innsamling.js"]) {
    assert.doesNotMatch(kilde(f), /registrerYtIntercept/, `${f} registrerer ingen egen betingelse lenger`);
  }
  // Ctrl/Cmd/Shift/Alt-klikk går til YouTube som før, og lenkene i selve
  // spilleren (reservene) fanges ikke.
  assert.match(spiller, /if \(!a \|\| a\.closest\("#modal-yt"\)\) return;\n\s*if \(e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey \|\| e\.altKey\) return;/);
  // «Spill alle» (watch_videos) spilles som kø i stedet for ny fane.
  assert.match(spiller, /const ider = ytSpillelisteIder\(a\.href\);\n\s*if \(ider\) \{\n\s*if \(apneYtSpiller\(ytWatchUrl\(ider\[0\], null, null\), `Spilleliste · \$\{ider\.length\} videoer`, \{ kø: ider\.slice\(1\) \}\)\) e\.preventDefault\(\);/);
  // Sperret video: tydelig melding med reserven som knapp, og reserven åpner
  // hele køen når det er en.
  assert.match(spiller, /const FEIL_TEKST = \{\n\s*100: /);
  assert.match(spiller, /settKino\(m, false\);[^]*?visFeil\(e\.data\);/);
  assert.match(spiller, /id="yt-feil" hidden role="alert"/);
  assert.match(spiller, /visFeil\(null\);\n\s*ramme\.innerHTML = "";[^]*?ramme\.innerHTML = `<iframe/, "meldingen nullstilles ved ny video");
  assert.match(spiller, /const ekstern = naa\.kø\.length\n\s*\? ytSpillelisteUrl\(\[naa\.video, \.\.\.naa\.kø\]\)\[0\]/);
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.yt-feil\[hidden\] \{ display: none; \}/);
  // Tasten L (v5.83): første lytteeksempel til artisten øverst, utenfor skrivefelt.
  assert.match(spiller, /if \(e\.key !== "l" && e\.key !== "L"\) return;\n\s*if \(erSkrivefelt\(document\.activeElement\)\) return;/);
  assert.match(spiller, /if \(m\?\.hva !== "artist"\) return;/);
  assert.match(spiller, /const eks = \(a\?\.musicExamples \|\| \[\]\)\.find\(\(x\) => safeUrl\(x\?\.url\)\);/, "det første eksempelet med gyldig lenke");
});

// --- Sidehistorikken (v5.95, brukerønske 2026-10-01) ----------------------------

test("presTast: ← og → går i sidehistorikken, i fri visning og med plan", () => {
  for (const o of [{}, { plan: true }]) {
    assert.equal(presTast(tast("ArrowLeft"), o), "sideTilbake");
    assert.equal(presTast(tast("ArrowRight"), o), "sideFram");
  }
  assert.equal(presTast(tast("ArrowLeft"), { iSkrivefelt: true }), null, "aldri i skrivefelt");
  assert.equal(presTast(tast("ArrowRight", { metaKey: true })), null, "Cmd+→ tilhører nettleseren");
});

test("historikkBesok og historikkSteg: som nettleserens tilbake og fram", () => {
  let h = TOM_HISTORIKK;
  for (const v of ["artist:a", "sjanger:Soul", "artist:b"]) h = historikkBesok(h, v);
  assert.deepEqual(h, { liste: ["artist:a", "sjanger:Soul", "artist:b"], idx: 2 });
  assert.equal(historikkBesok(h, "artist:b"), h, "samme side: ingenting");
  assert.equal(historikkBesok(h, ""), h, "tomt lerret er ingen side");
  assert.equal(historikkBesok(h, "yt:abcdefghijk"), h, "lytteeksempelet er ingen side");
  // ← på kortet lukker det øverste og viser siden bak: et steg tilbake.
  const bak = historikkBesok(h, "sjanger:Soul");
  assert.deepEqual(bak, { liste: h.liste, idx: 1 });
  // Pil: ett steg tilbake og fram, null ved endene.
  const s1 = historikkSteg(h, -1);
  assert.deepEqual(s1, { h: { liste: h.liste, idx: 1 }, vis: "sjanger:Soul" });
  assert.equal(historikkSteg(h, 1), null, "ingenting foran");
  assert.equal(historikkSteg({ liste: ["a:1"], idx: 0 }, -1), null, "ingenting bak");
  // Ny side etter tilbake: det som lå foran forkastes.
  const ny = historikkBesok(s1.h, "tiår:1960");
  assert.deepEqual(ny, { liste: ["artist:a", "sjanger:Soul", "tiår:1960"], idx: 2 });
  // Taket.
  let lang = TOM_HISTORIKK;
  for (let i = 0; i < HISTORIKK_MAKS + 5; i++) lang = historikkBesok(lang, `artist:${i}`);
  assert.equal(lang.liste.length, HISTORIKK_MAKS);
  assert.equal(lang.liste[0], "artist:5");
});

test("erPlanVideo og historikkBesok: lytteeksemplene som er stopp i planen, er sider (v7.49)", () => {
  const stopp = [{ vis: "artist:x" }, { vis: "yt:6CSiU0j_lFA::70" }, { vis: "yt:Cny3XX2-2Mc:RDCny3XX2-2Mc:260" }, { vis: "artist:y" }];
  assert.equal(erPlanVideo("yt:6CSiU0j_lFA::70", stopp), true);
  assert.equal(erPlanVideo("yt:6CSiU0j_lFA::71", stopp), false, "annen starttid er ikke stoppet");
  assert.equal(erPlanVideo("yt:annen", stopp), false, "et lytteeksempel spilt oppå et kort");
  assert.equal(erPlanVideo("artist:x", stopp), false, "bare lytteeksempler");
  assert.equal(erPlanVideo("yt:6CSiU0j_lFA::70", null), false, "uten plan");
  // Gjennom planen: X, video A, video B, Y. Tilbake fra Y: B, A, X.
  let h = TOM_HISTORIKK;
  for (const s of stopp) h = historikkBesok(h, s.vis, { planStopp: stopp });
  assert.deepEqual(h.liste, stopp.map((s) => s.vis));
  assert.equal(historikkBesok(h, "yt:annen", { planStopp: stopp }), h, "ikke et stopp: ingen side");
  assert.equal(historikkBesok(TOM_HISTORIKK, "yt:6CSiU0j_lFA::70"), TOM_HISTORIKK, "uten plan: ingen side, som før");
  const s1 = historikkSteg(h, -1);
  assert.equal(s1.vis, "yt:Cny3XX2-2Mc:RDCny3XX2-2Mc:260");
  assert.equal(historikkSteg(s1.h, -1).vis, "yt:6CSiU0j_lFA::70");
});

test("historikkTilbake: ← fra et lytteeksempel oppå kortet går til kortet, ikke til siden før (v7.49)", () => {
  const h = { liste: ["artist:a", "artist:b"], idx: 1 };
  assert.deepEqual(historikkTilbake(h, "yt:abcdefghijk"), { h, vis: "artist:b" }, "videoen oppå B: tilbake til B");
  assert.deepEqual(historikkTilbake(h, "artist:b"), { h: { liste: h.liste, idx: 0 }, vis: "artist:a" }, "på B: ett steg tilbake");
  assert.deepEqual(historikkTilbake(h, null), { h: { liste: h.liste, idx: 0 }, vis: "artist:a" }, "ingenting øverst (oversikten, søket): ett steg tilbake");
  const v = { liste: ["artist:a", "yt:abcdefghijk::70"], idx: 1 };
  assert.equal(historikkTilbake(v, "yt:abcdefghijk::95").vis, "artist:a", "samme video med ny starttid er samme side");
  assert.equal(historikkTilbake(TOM_HISTORIKK, "yt:abcdefghijk"), null, "tom historikk");
});

test("normaliserHistorikk: tåler tull fra sessionStorage", () => {
  assert.deepEqual(normaliserHistorikk(null), { liste: [], idx: -1 });
  // Lytteeksemplene i lista er kjøreplanens stopp (v7.49) og står seg over en omlasting.
  assert.deepEqual(normaliserHistorikk({ liste: ["artist:a", "", 7, "yt:", "yt:x::70", "sjanger:B"], idx: 9 }), { liste: ["artist:a", "yt:x::70", "sjanger:B"], idx: 2 });
  assert.deepEqual(normaliserHistorikk({ liste: ["artist:a"], idx: "x" }), { liste: ["artist:a"], idx: 0 });
});

// --- Inn- og uttoning i spilleren (v6.40, brukerbestilling 2026-10-05) ------

test("toningsSteg: ut 1,5 s før slutten, inn igjen etter spoling tilbake, aldri uten varighet", () => {
  assert.equal(YT_TONING_MS, 1500);
  assert.equal(toningsSteg("inn", 200, 190), null, "10 s igjen");
  assert.equal(toningsSteg("inn", 200, 198.5), "ut", "nøyaktig 1,5 s igjen");
  assert.equal(toningsSteg("inn", 200, 199.9), "ut");
  assert.equal(toningsSteg("ut", 200, 199), null, "toner alt ut");
  assert.equal(toningsSteg("ut", 200, 198), null, "ikke inn igjen rett ved grensen (ingen veksling)");
  assert.equal(toningsSteg("ut", 200, 120), "inn", "spolt tilbake");
  assert.equal(toningsSteg(null, 200, 199), null, "ikke tonet inn ennå");
  assert.equal(toningsSteg("inn", 0, 0), null, "ukjent varighet (direktesending)");
  assert.equal(toningsSteg("inn", 200, NaN), null);
});

test("ytEmbedUrl: uten autoplay når spilleren starter videoen selv", () => {
  assert.match(ytEmbedUrl("https://youtu.be/dQw4w9WgXcQ", { autoplay: false }), /[?&]autoplay=0/);
  assert.match(ytEmbedUrl("https://youtu.be/dQw4w9WgXcQ"), /[?&]autoplay=1/, "standard som før");
});

test("spilleren toner inn og ut, og lukkingen venter ikke på uttoningen", () => {
  const spiller = kilde("yt-spiller.js");
  // Alle lukkeveier går gjennom lukkMedToning, og lukkingen skjer med én gang.
  assert.match(spiller, /m\._beforeClose = \(\) => \{\n\s*lukkMedToning\(m\);\n\s*return true;/);
  // Uten API-et: autoplay som før; med det: start selv etter nedtoning.
  assert.match(spiller, /autoplay: !toning\.aktiv/);
  assert.match(spiller, /spiller\.setVolume\(0\);\n\s*spiller\.unMute\(\);\n\s*\}\n\s*spiller\.playVideo\(\);/);
  // v6.56: YouTube husker «dempet» mellom spillere, og isMuted() kan henge
  // etter unMute(). Lyden styres derfor alltid når spilleren ikke er dempet.
  assert.match(spiller, /return toning\.aktiv && spillerKlar && !!spiller\?\.setVolume && !dempet;/);
  // Volumet tilbake før spilleren fjernes, så YouTube ikke husker 0.
  assert.match(spiller, /spiller\.pauseVideo\(\); spiller\.setVolume\(malVolum\);/);
  // Et nytt klipp eller lukking avbryter ventende iframer og tidtakere.
  assert.match(spiller, /if \(gen !== toning\.gen\) return;/);
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.yt-svart \{[^}]*pointer-events: none;/, "klikk når YouTubes knapper");
  assert.match(css, /#modal-yt\.yt-uttoning \{ display: flex; pointer-events: none;/);
});

// v6.49 (brukerønske 2026-10-06): venstre og høyre går i sidene som er vist,
// og til forrige og neste stopp når det ikke finnes noen side i den retningen.
test("pilene faller tilbake på stoppene, og komma og X er koblet", () => {
  const pres = kilde("presentasjon.js");
  // Fra oppsummeringen går ← rett til siste stopp (v7.49).
  assert.match(pres, /case "sideTilbake": return erPaaOppsummeringen\(\) \? gaTilStopp\(stoppIdx - 1\) : gaISideHistorikk\(-1\) \|\| gaTilStopp\(stoppIdx - 1\);/);
  assert.match(pres, /case "sideFram": return gaISideHistorikk\(1\) \|\| gaTilStopp\(stoppIdx \+ 1\);/);
  assert.match(pres, /if \(!steg\) return false;\n\s*if \(!lukkAlleKort\(\)\) return true;/, "et kort som nekter å lukkes, hopper ikke til neste stopp");
  assert.match(pres, /case "innstillinger": return vekslPanel\(\);/);
  assert.match(pres, /case "avslutt": return avsluttPresentasjon\(\);/);
  const rader = PRES_TASTER.flatMap((g) => g.rader);
  assert.ok(rader.some((r) => r.taster.includes(",")) && rader.some((r) => r.taster.includes("X")), "tastoversikten nevner dem");
});

// --- Lerret på annen skjerm og private notater (v6.50, brukerbestilling 2026-10-07) ---

test("notatNokkel: artist, sjanger, innovasjon og tiår; tiåret har ett notat for begge fanene", () => {
  assert.equal(notatNokkel("artist:abc123"), "artist:abc123");
  assert.equal(notatNokkel("sjanger:Electric blues"), "sjanger:Electric%20blues");
  assert.equal(notatNokkel("sjanger:R&B"), "sjanger:R%26B");
  assert.equal(notatNokkel("tech:t1"), "tech:t1");
  assert.equal(notatNokkel("tiår:1950:society"), "tiår:1950");
  assert.equal(notatNokkel("tiår:1950:tech"), "tiår:1950");
  for (const v of ["yt:dQw4w9WgXcQ", "historie:Blues", "varmekart", "artist", "", null, undefined]) {
    assert.equal(notatNokkel(v), null, String(v));
  }
});

test("lerretAvstem: felles bunn beholdes, det over lukkes, neste kort åpnes ett om gangen", () => {
  const A = { vis: "sjanger:Bebop" }, B = { vis: "artist:x" }, C = { vis: "artist:y" };
  assert.deepEqual(lerretAvstem([A, B], [A, B]), { lukk: 0, aapne: null, oppdater: [], ferdig: true });
  assert.deepEqual(lerretAvstem([A], [A, B]), { lukk: 0, aapne: B, oppdater: [], ferdig: false });
  assert.deepEqual(lerretAvstem([A, B], [A]), { lukk: 1, aapne: null, oppdater: [], ferdig: false });
  assert.deepEqual(lerretAvstem([A, B], [A, C]), { lukk: 1, aapne: C, oppdater: [], ferdig: false }, "nytt mål på samme plass");
  assert.deepEqual(lerretAvstem([], [A, B, C]).aapne, A, "nederst først");
  assert.equal(lerretAvstem([A, B], []).lukk, 2);
});

test("lerretAvstem: kopier uten mål sammenlignes på id, og nytt innhold oppdateres på stedet", () => {
  const sok1 = { id: "modal-sok", hash: "1" }, sok2 = { id: "modal-sok", hash: "2" };
  assert.deepEqual(lerretAvstem([sok1], [sok2]), { lukk: 0, aapne: null, oppdater: [0], ferdig: false });
  assert.equal(lerretAvstem([sok1], [sok1]).ferdig, true);
  assert.deepEqual(lerretAvstem([{ vis: "artist:x" }], [sok1]), { lukk: 1, aapne: sok1, oppdater: [], ferdig: false });
});

test("lerretTast: F er lerretets egen fullskjerm, resten går til styringen", () => {
  const t = (key, mod = {}) => lerretTast({ key, ...mod });
  assert.equal(t("f"), "full");
  assert.equal(t("F"), "full");
  for (const k of ["ArrowRight", "PageDown", "b", ".", "1", "Escape", " "]) assert.equal(t(k), "send", k);
  assert.equal(t("Shift"), null);
  assert.equal(t("r", { metaKey: true }), null, "Cmd+R tilhører nettleseren");
});

test("ytFolg: lerretet følger pause, avspilling og tydelig spoling", () => {
  assert.deepEqual(ytFolg({ tilstand: 2, tid: 30 }, { tilstand: 1, tid: 30.4 }), { spol: null, handling: "pause" });
  assert.deepEqual(ytFolg({ tilstand: 1, tid: 30 }, { tilstand: 2, tid: 30 }), { spol: null, handling: "spill" });
  assert.deepEqual(ytFolg({ tilstand: 1, tid: 90, spolt: true }, { tilstand: 1, tid: 31 }), { spol: 90, handling: null });
  assert.deepEqual(ytFolg({ tilstand: 1, tid: 20 }, { tilstand: 1, tid: 33 }), { spol: null, handling: null }, "en styring som startet sent, drar ikke lerretet tilbake");
  assert.deepEqual(ytFolg({ tilstand: 1, tid: 31 }, { tilstand: 1, tid: 30 }), { spol: null, handling: null }, "små forskjeller rettes ikke");
  assert.deepEqual(ytFolg({ tilstand: 1, tid: 5 }, { tilstand: 0, tid: 200 }).handling, null, "ferdig spilt startes ikke av seg selv");
  assert.deepEqual(ytFolg(null, { tilstand: 1, tid: 0 }), { spol: null, handling: null });
});

test("P er notatene, bare for læreren, og lærerens egne verktøy vises aldri på lerretet", () => {
  assert.equal(presTast(tast("p")), "notater");
  assert.equal(presTast(tast("P")), "notater");
  assert.equal(presTast(tast("p"), { iSkrivefelt: true }), null, "P skrives i notatfeltet");
  const rad = PRES_TASTER.flatMap((g) => g.rader).find((r) => r.taster.includes("P"));
  assert.ok(rad && rad.laerer);
  for (const id of ["modal-timeliste", "modal-pres-taster", "modal-visning"]) assert.ok(LERRET_PRIVAT.has(id), id);
  const pres = kilde("presentasjon.js");
  assert.match(pres, /case "notater": return erLerret \? undefined : vekslNotater\(\);/);
  assert.match(pres, /planId = erLerret \? null : les\(LAGRING\.plan\) \|\| null;/, "lerretet spiller ingen kjøreplan selv");
  assert.match(pres, /lerretSlutt\(\);\n\s*for \(const k of Object\.values\(LAGRING\)\)/, "Avslutt lukker lerretet også");
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.pres-lerret :is\(#pres-bar, #pres-varsel, #aktiv-plan-pille, #samle-bar, #pres-notater\) \{ display: none !important; \}/, "notatene og verktøylinja aldri på lerretet");
});

test("de private notatene er med i lærerens sikkerhetskopi, og importen skriver dem tilbake", () => {
  const imp = readFileSync(new URL("../../js/laerer/teacher-import.js", import.meta.url), "utf8");
  // Fra v7.19 uten sikkerhetskopiene av visningene (visningskopi.test.js).
  assert.match(imp, /const notater = utenKopier\(state\.notater\);\n\s*if \(Object\.keys\(notater\)\.length\) out\.notater = notater;/);
  assert.match(imp, /const KNOWN_IMPORT_KEYS = new Set\(\[[^\]]*"notater"/);
  assert.match(imp, /await lagreNotat\(nokkel, v\.tekst\);/);
  assert.match(imp, /nokkel\.includes\("\/"\)/, "ingen understier i Firestore");
  const t = readFileSync(new URL("../../js/teacher.js", import.meta.url), "utf8");
  assert.match(t, /subscribeNotater\(\(n\) => \{ state\.notater = n \|\| \{\}; \}, \(\) => \{\}\);/);
});

// v6.51 (brukerønske 2026-10-07): Å går rett til redigering av notatet.
test("Å redigerer de private notatene, bare i lærerens vindu, og aldri før notatene har landet", () => {
  assert.equal(presTast(tast("å")), "notatRediger");
  assert.equal(presTast(tast("Å")), "notatRediger");
  assert.equal(presTast(tast("å"), { iSkrivefelt: true }), null, "å skrives i notatfeltet");
  assert.equal(presTast(tast("å", { repeat: true })), null);
  const rad = PRES_TASTER.flatMap((g) => g.rader).find((r) => r.taster.includes("Å"));
  assert.ok(rad && rad.laerer);
  assert.match(kilde("presentasjon.js"), /case "notatRediger": return erLerret \? undefined : redigerNotater\(\);/);
  const n = kilde("pres-notater.js");
  assert.match(n, /if \(!kort \|\| !erLaerer\(\) \|\| !lastet\) return tegn\(\);/, "et tomt felt skal aldri kunne lagres over et notat som ikke har landet");
  assert.match(n, /if \(redigerVedLasting\) \{ redigerVedLasting = false; if \(!redigerer\) return startRedigering\(\); \}/);
});

// v6.52 (brukerønske 2026-10-07): slektstreet på lerretet uten sidebytte, og
// samme utsnitt som styringen.
test("treUtsnitt og treTransform: samme midtpunkt og bredde av treet på en større skjerm", () => {
  const u = treUtsnitt("translate(20,10) scale(0.56)", 1000, 600);
  assert.deepEqual(u, { cx: 857.1, cy: 517.9, bredde: 1785.7 });
  // Tilbake på samme scene: samme kamera (innenfor avrundingen).
  const [, tx, ty, sc] = treTransform(u, 1000, 600).match(/translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)\)/).map(Number);
  assert.ok(Math.abs(tx - 20) < 0.1 && Math.abs(ty - 10) < 0.1 && Math.abs(sc - 0.56) < 0.001);
  // På en dobbelt så bred scene: dobbel skala, samme midtpunkt.
  const stor = treTransform(u, 2000, 1200).match(/scale\(([-\d.]+)\)/)[1];
  assert.ok(Math.abs(Number(stor) - 1.12) < 0.001);
  assert.equal(treUtsnitt("", 1000, 600), null);
  assert.equal(treUtsnitt("translate(1,2) scale(0)", 1000, 600), null);
  assert.equal(treUtsnitt("translate(1,2) scale(1)", 0, 600), null);
  assert.equal(treTransform(null, 1000, 600), null);
});

test("lerretet viser treet i en ramme på forsiden og åpnes alltid på forsiden", () => {
  const l = kilde("lerret.js");
  assert.match(l, /window\.open\(sideUrl\("index"\), "pensum-lerret"/);
  assert.match(l, /if \(sideNavn\(\) === "index" && d\.side === "tre"\) \{\n\s*visTreRamme\(true\);/);
  assert.match(l, /if \(innebygd\) return;\n\s*\/\/ Forsiden viser treet i rammen/, "rammen bytter aldri side selv");
  assert.match(l, /folgere\.delete\(String\(d\.id \|\| "\?"\)\);/, "rammen kan si farvel uten å koble fra lerretet");
  assert.match(kilde("presentasjon.js"), /if \(!\(erLerret && lerretInnebygd\(\)\) && !gjennomgang\) fullskjermVedForsteHandling\(\);/);
  const css = readFileSync(new URL("../../css/styles.css", import.meta.url), "utf8");
  assert.match(css, /#lerret-tre \{ position: fixed; inset: 0;/);
});

// v6.56 (teknisk gjennomgang før første bruk): en liste som åpnes, gir
// søkefeltet sitt fokus. Fra et TOMT felt går venstre og høyre pil likevel
// til forrige og neste side; med tekst i feltet flytter de markøren.
test("presTast: venstre og høyre pil fra et tomt søkefelt", async () => {
  const { erTomtLinjefelt } = await import("../../js/felles/vis-lenke.js");
  const tomt = { iSkrivefelt: true, tomtFelt: true };
  assert.equal(presTast(tast("ArrowLeft"), tomt), "sideTilbake");
  assert.equal(presTast(tast("ArrowRight"), tomt), "sideFram");
  assert.equal(presTast(tast("x"), tomt), null, "bokstavene skrives fortsatt");
  assert.equal(presTast(tast("ArrowUp"), { ...tomt, plan: true }), null);
  assert.equal(presTast(tast("ArrowLeft"), { iSkrivefelt: true, tomtFelt: false }), null);
  assert.equal(erTomtLinjefelt({ tagName: "INPUT", type: "search", value: "" }), true);
  assert.equal(erTomtLinjefelt({ tagName: "INPUT", type: "text", value: "" }), true);
  assert.equal(erTomtLinjefelt({ tagName: "INPUT", type: "search", value: "a" }), false);
  assert.equal(erTomtLinjefelt({ tagName: "INPUT", type: "number", value: "" }), false);
  assert.equal(erTomtLinjefelt({ tagName: "TEXTAREA", value: "" }), false);
  assert.equal(erTomtLinjefelt(null), false);
  const kildeP = readFileSync(new URL("../../js/visning/presentasjon.js", import.meta.url), "utf8");
  assert.match(kildeP, /tomtFelt: erTomtLinjefelt\(document\.activeElement\),/);
});

// Oversikten med O (v6.72) viser hvor langt visningen har kommet (v6.80,
// brukerønske 2026-10-12): gått gjennom og der dere står.
test("oversiktStatus: der dere står går foran gått gjennom; et mål som står flere ganger, teller alle plassene", () => {
  assert.equal(oversiktStatus([3], new Set([0, 1]), 3), "naa");
  assert.equal(oversiktStatus([3], new Set([3]), 3), "naa");
  assert.equal(oversiktStatus([0, 5], new Set([5]), 2), "besokt");
  assert.equal(oversiktStatus([0, 5], [0], null), "besokt", "array går også");
  assert.equal(oversiktStatus([4], new Set([0, 1]), null), "");
  assert.equal(oversiktStatus(undefined, undefined, null), "");
});

test("visningen husker stoppene som er vist, og nullstiller ved ny start uten ?stopp", async () => {
  const { readFileSync } = await import("node:fs");
  const kilde = readFileSync(new URL("../../js/visning/presentasjon.js", import.meta.url), "utf8");
  assert.match(kilde, /besokt: "pensumPresBesokt"/);
  assert.match(kilde, /if \(!p\.oversikt\) merkBesokt\(p\.stopp\);/);
  assert.match(kilde, /if \(!medStopp\) \{ try \{ sessionStorage\.removeItem\(LAGRING\.besokt\); \}/);
  assert.match(kilde, /oversiktStatus\(p\.stoppene, besokt, naa\)/);
});

test("i visningen tar dialogen fokuset, ikke ←-knappen (ingen fokusramme på lerretet, v6.80)", async () => {
  const { readFileSync } = await import("node:fs");
  const les = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
  assert.match(les("js/ui/ui-modal.js"), /\(\(iVisning \? null : focusables\(el\)\[0\]\) \|\| dialog\)\?\.focus\(\);/);
  assert.match(les("css/styles.css"), /body\.presentasjon \.modal:focus \{ outline: none; \}/);
});

// Audit v5.93 funn 6: ›-knappen og «neste: …»-feltet hadde samme id, og
// teksten havnet i knappen. Ingen id skal stå to ganger i verktøylinja.
test("verktøylinja i visningen har ingen doble id-er", () => {
  const src = readFileSync(new URL("../../js/visning/presentasjon.js", import.meta.url), "utf8");
  const ider = [...src.matchAll(/\bid="([a-z0-9-]+)"/g)].map((m) => m[1]);
  const doble = ider.filter((x, i) => ider.indexOf(x) !== i);
  assert.deepEqual([...new Set(doble)], []);
  assert.match(src, /getElementById\("pres-neste-tekst"\)/);
});

// Audit v5.93 funn 4: en aktiv kjøreplan husket fra en tidligere sidevisning
// regnes som sett, så en slettet plan avslutter byggingen når planene er
// lastet, i stedet for å stå på «laster …» for alltid.
test("en husket aktiv kjøreplan som er slettet, avslutter byggingen", () => {
  const src = readFileSync(new URL("../../js/visning/plan-meny.js", import.meta.url), "utf8");
  const init = src.slice(src.indexOf("export function initPlanMeny()"));
  assert.match(init, /aktivId = lesAktiv\(\);\n[\s\S]*?aktivSett = !!aktivId;/);
  assert.match(src, /if \(aktivId && aktivSett && planeneLastet\(\) && !plan\) \{ settAktivPlan\(null\); return; \}/);
});

// Audit v5.93 funn 5: stopp lagt til planen mens editoren sto åpen, skal ikke
// skrives over når editoren lagrer hele lista.
test("stoppLagtTilSiden finner stoppene som kom til mens editoren sto åpen", async () => {
  const { stoppLagtTilSiden } = await import("../../js/visning/presentasjon-modell.js");
  const grunnlag = ["artist:a", "artist:b"];
  const naa = [{ vis: "artist:a" }, { vis: "artist:b" }, { vis: "artist:c", nivaa: 2 }, { vis: "artist:c" }];
  // Kladden har flyttet og fjernet b, og lagt til d selv.
  const kladd = [{ vis: "artist:a" }, { vis: "artist:d" }];
  assert.deepEqual(stoppLagtTilSiden(grunnlag, naa, kladd), [{ vis: "artist:c", nivaa: 2 }]);
  // b ble fjernet i kladden og skal ikke komme tilbake.
  assert.ok(!stoppLagtTilSiden(grunnlag, naa, kladd).some((s) => s.vis === "artist:b"));
  // En ny plan (uten grunnlag og uten plan i state) gir ingenting.
  assert.deepEqual(stoppLagtTilSiden(undefined, undefined, kladd), []);
  // Stopp kladden alt har, regnes ikke som nye.
  assert.deepEqual(stoppLagtTilSiden(["artist:a"], [{ vis: "artist:a" }, { vis: "artist:d" }], kladd), []);
  const src = readFileSync(new URL("../../js/visning/visning.js", import.meta.url), "utf8");
  assert.match(src, /grunnlag: p\.stopp\.map\(\(s\) => s\.vis\)/);
  assert.match(src, /stopp: \[\.\.\.kladd\.stopp, \.\.\.lagtTil\]/);
});

// Audit v5.93 funn 22: L og S gjør ingenting mens skjermen er svart.
test("svart skjerm sperrer L og S", () => {
  const src = readFileSync(new URL("../../js/visning/presentasjon.js", import.meta.url), "utf8");
  const blokk = src.slice(src.indexOf("Mens skjermen er svart"), src.indexOf("function erSvart()"));
  assert.match(blokk, /if \(\["l", "L", "s", "S"\]\.includes\(e\.key\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); return; \}/);
  assert.match(blokk, /\}, true\);/, "capture-fasen, før appens egne taster");
});

// ---------------------------------------------------------------------------
//  v7.26: små forbedringer i Visning (vurderingen 2026-11-09)
// ---------------------------------------------------------------------------

test("planMedTittel finner planen med samme tittel, uansett store bokstaver og mellomrom", async () => {
  const { planMedTittel } = await import("../../js/visning/presentasjon-modell.js");
  const planer = {
    a: { tittel: "R&B 1954–1985", laget: "2026-11-06T10:00:00.000Z", stopp: [] },
    b: { tittel: "r&b  1954–1985 ", laget: "2026-11-06T10:10:00.000Z", stopp: [{ vis: "artist:x" }] },
    c: { tittel: "Soul", laget: "2026-11-07T10:00:00.000Z", stopp: [] },
  };
  // Den nyeste av to like vinner.
  assert.deepEqual(planMedTittel(planer, "R&B 1954–1985"), ["b", planer.b]);
  assert.equal(planMedTittel(planer, "SOUL")[0], "c");
  assert.equal(planMedTittel(planer, "Blues"), null);
  assert.equal(planMedTittel(planer, "  "), null);
  assert.equal(planMedTittel(null, "Soul"), null);
  // Utskriftssiden spør før den lager en plan med en tittel som finnes.
  const ut = readFileSync(new URL("../../js/utskrift.js", import.meta.url), "utf8");
  assert.match(ut, /const gammel = planMedTittel\(normaliserPlaner\(state\.content\?\.presentasjoner\?\.planer\), tittel\);/);
  assert.match(ut, /await savePlan\(gammel\[0\], \{ stopp \}\);/, "Erstatt rører bare stoppene");
});

test("plassFraTekst: 1 er øverst, for store og små tall klemmes, annet gir null", async () => {
  const { plassFraTekst } = await import("../../js/visning/presentasjon-modell.js");
  assert.equal(plassFraTekst("1", 62), 0);
  assert.equal(plassFraTekst(" 62 ", 62), 61);
  assert.equal(plassFraTekst("99", 62), 61);
  assert.equal(plassFraTekst("0", 62), 0);
  assert.equal(plassFraTekst("-4", 62), 0);
  for (const feil of ["", "tre", "2.5", "1e2", null, undefined]) assert.equal(plassFraTekst(feil, 62), null, String(feil));
  assert.equal(plassFraTekst("1", 0), null);
});

test("redigeringen: nivået bak en knapp, nummeret flytter, og angre etter sletting", () => {
  const vis = readFileSync(new URL("../../js/visning/visning.js", import.meta.url), "utf8");
  assert.doesNotMatch(vis, /<select data-pres-nivaa=/, "nedtrekkslista er borte");
  assert.match(vis, /data-pres-nivaa-knapp="\$\{i\}"/);
  assert.match(vis, /data-pres-plass="\$\{i\}"/);
  // Lukking uten endringer spør ikke, men slipper et hvilende opptak løs.
  assert.match(vis, /if \(!kladd\) return true;\n\s*if \(!kladdEndret\(\)\) \{ lukkKladd\(\); renderKladd\(\); return true; \}/);
  assert.match(vis, /kladd\.start = kladdBilde\(\);/);
  // Angre: planen huskes uten samleøktenes merker, og påminnelsene med den.
  assert.match(vis, /const \{ samle, \.\.\.raa \} = JSON\.parse/);
  assert.match(vis, /tilbyAngre\(id, raa, pam\);/);
  assert.match(vis, /if \(!\(await vakt\(savePlan\(a\.id, a\.plan\)\)\)\) return;/);
  // Ett navn: «Legg til i», ikke «Bygg på», i det læreren ser.
  const meny = readFileSync(new URL("../../js/visning/plan-meny.js", import.meta.url), "utf8");
  assert.match(meny, /`Legger til i «<strong>\$\{escapeHtml\(plan\.tittel\)\}<\/strong>» · \$\{plan\.stopp\.length\} stopp`/);
  assert.match(vis, />Ny \+ legg til …<\/button>/);
  for (const [navn, src] of [["visning.js", vis], ["plan-meny.js", meny]]) {
    const synlig = src.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
    assert.doesNotMatch(synlig, /[Bb]ygg(er|es)? på/, `${navn}: «bygg på» i teksten læreren ser`);
  }
});

test("redigeringen (v7.31): Legg til står over stopplista, og hintet har oversiktens rekkefølge", () => {
  const v = lesJs("visning.js");
  const sok = v.indexOf('id="pres-adm-sok"');
  const stopp = v.indexOf('id="pres-adm-stopp"');
  assert.ok(sok > 0 && stopp > sok, "søket, så stoppene");
  assert.match(v, /gruppert etter oversikter, sjangre, artister, lytteeksempler og så videre/);
});

// Gjennomgang for studentene (v7.48): lenkene og regelen for hvem som får
// spille en plan i visningen.
test("gjennomgangLenke og GJENNOMGANG_TILBAKE: visningen merket som gjennomgang, og veien tilbake til kortet med timene", () => {
  assert.equal(gjennomgangLenke("t1"), "index.html?presentasjon=t1&gjennomgang=1");
  assert.equal(gjennomgangLenke("a b/c"), "index.html?presentasjon=a%20b%2Fc&gjennomgang=1");
  assert.equal(new URLSearchParams(gjennomgangLenke("x").split("?")[1]).get(GJENNOMGANG_PARAM), "1");
  assert.equal(GJENNOMGANG_TILBAKE, "index.html?visning=1");
});

test("planTilgang: læreren spiller alle planene, studentene bare delte timer med «Fra timene» på", () => {
  const delt = { delt: true, stopp: [] };
  const privat = { stopp: [] };
  assert.equal(planTilgang(privat, { laerer: true }), "ja");
  assert.equal(planTilgang(delt, { fraTimene: true }), "ja");
  assert.equal(planTilgang(delt, { fraTimene: false }), "nei", "bryteren er av");
  assert.equal(planTilgang(privat, { fraTimene: true }), "nei", "ikke delt");
  assert.equal(planTilgang({ delt: "true" }, { fraTimene: true }), "nei", "bare true teller");
  assert.equal(planTilgang(undefined, { laerer: true }), "nei", "finnes ikke");
  // Innloggingen er ikke avklart: en delt time spilles med en gang, en
  // privat plan venter, for det kan være læreren som har åpnet den.
  assert.equal(planTilgang(delt, { authAvklart: false, fraTimene: true }), "ja");
  assert.equal(planTilgang(privat, { authAvklart: false, fraTimene: true }), "vent");
  assert.equal(planTilgang(privat, { authAvklart: true, fraTimene: true }), "nei");
});

test("nesteUtenSlide: hopper over slidene, -1 når det ikke er flere stopp", () => {
  const stopp = [{ vis: "artist:a" }, { vis: "slide:s1" }, { vis: "slide:s2" }, { vis: "tiår:1950" }];
  const erSlide = (v) => String(v || "").startsWith("slide:");
  assert.equal(nesteUtenSlide(stopp, 0, erSlide), 0);
  assert.equal(nesteUtenSlide(stopp, 1, erSlide), 3);
  assert.equal(nesteUtenSlide(stopp, 4, erSlide), -1);
  assert.equal(nesteUtenSlide([{ vis: "slide:x" }], 0, erSlide), -1);
  assert.equal(nesteUtenSlide(null, 0, erSlide), -1);
});

test("tellerUtenSlides og antallStopp: slidene telles ikke når de hoppes over", () => {
  const stopp = [{ vis: "artist:a" }, { vis: "slide:sabc123" }, { vis: "tiår:1950" }, { vis: "artist:b" }];
  const erSlide = (v) => String(v || "").startsWith("slide:");
  assert.equal(tellerUtenSlides(0, stopp, erSlide), "Oversikt");
  assert.equal(tellerUtenSlides(1, stopp, erSlide), "1/3");
  assert.equal(tellerUtenSlides(3, stopp, erSlide), "2/3");
  assert.equal(tellerUtenSlides(4, stopp, erSlide), "3/3");
  assert.equal(tellerUtenSlides(5, stopp, erSlide), "Oppsummering");
  // Uten slider er det samme tekst som før.
  const uten = stopp.filter((s) => !erSlide(s.vis));
  for (let i = 0; i <= uten.length + 1; i++) assert.equal(tellerUtenSlides(i, uten, erSlide), tellerTekst(i, uten.length));
  assert.equal(antallStopp(stopp, true, erSlide), 3);
  assert.equal(antallStopp(stopp, false, erSlide), 4);
  assert.equal(antallStopp(null, true, erSlide), 0);
});
