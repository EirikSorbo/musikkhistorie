// Utskriften (v5.56): utvalget, sammensetningen av heftet og tittelforslaget.
// Modellen er DOM-fri, så alt som avgjør HVA som kommer på papir og i hvilken
// rekkefølge, måles her. Sjangertreet kommer fra frøet (seed-model), som i
// de andre testene.
import "../helpers/seed-model.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  kanoniskVis, normaliserUtvalg, planTilUtvalg, normaliserLagret, normaliserTittel,
  settSammen, foreslaaTittel, tellingerTekst, utvidUtvalg, barnAv, alleUnder, heltPensum,
  DELER, STANDARD_DELER, TITTEL_MAKS, UNDERSJANGRE_LOSE, ROTTER,
} from "../../js/utskrift/utskrift-modell.js";
import { isVisible } from "../../js/felles/limits.js";
import { GENEALOGY_ROOT_GENRES, GENEALOGY_META_GENRES } from "../../js/sjangre/genre-model.js";

const NAA = 2026;

const ARTISTER = [
  { id: "bessie", name: "Bessie Smith", status: "active", priority: 3, metaGenre: "Blues", instrument: "Vokal",
    birthYear: 1894, deathYear: 1937, influenceStart: 1923, influenceEnd: 1933, recordLabel: "Columbia", geography: "New York",
    mainGenre: ["Blues"], subGenre: ["Classic blues"], description: "Empress of the Blues.",
    keyWorks: [{ title: "St. Louis Blues", year: 1925 }, { title: "Downhearted Blues", year: 1923 }],
    musicExamples: [{ label: "St. Louis Blues", url: "https://www.youtube.com/watch?v=3rd9IaA_uJI", year: 1925 }],
    kilder: [{ text: "Encyclopædia Britannica.", url: "https://www.britannica.com/biography/Bessie-Smith" }],
    imageUrl: "https://upload.wikimedia.org/wikipedia/commons/d/d0/Bessie.jpg", imageCredit: "Foto: Wikimedia" },
  { id: "robert", name: "Robert Johnson", status: "active", priority: 3, metaGenre: "Blues", instrument: "Gitar",
    birthYear: 1911, deathYear: 1938, influenceStart: 1936, influenceEnd: 1938,
    mainGenre: ["Blues"], subGenre: ["Delta blues"], description: "Delta blues.",
    musicExamples: [{ label: "Cross Road Blues", url: "https://www.youtube.com/watch?v=GtDlZdhHRCI", year: 1937 }],
    kilder: [{ text: "Encyclopædia Britannica.", url: "https://www.britannica.com/biography/Robert-Johnson-American-musician" },
      { text: "Encyclopædia Britannica.", url: "https://www.britannica.com/biography/Robert-Johnson-American-musician" }] },
  { id: "muddy", name: "Muddy Waters", status: "active", priority: 3, metaGenre: "Blues", instrument: "Gitar",
    birthYear: 1913, deathYear: 1983, influenceStart: 1948, influenceEnd: 1964, recordLabel: "Chess",
    mainGenre: ["Electric blues"], subGenre: ["Chicago blues"], description: "Chicago.",
    musicExamples: [{ label: "Got My Mojo Working", url: "https://www.youtube.com/watch?v=-SBmury81Ws", year: 1957 }],
    kilder: ["Encyclopædia Britannica."] },
  { id: "miles", name: "Miles Davis", status: "active", priority: 3, metaGenre: "Jazz", instrument: "Trompet",
    birthYear: 1926, deathYear: 1991, influenceStart: 1949, influenceEnd: 1991, mainGenre: ["Cool jazz", "Modal jazz"],
    description: "Jazz.", musicExamples: [], kilder: [] },
  { id: "beyonce", name: "Beyoncé", status: "active", priority: 2, metaGenre: "R&B", instrument: "Vokal",
    birthYear: 1981, influenceStart: 1997, mainGenre: ["Cont. R&B"], description: "R&B.", musicExamples: [] },
  { id: "skjult", name: "Skjult artist", status: "active", priority: -1, metaGenre: "Blues", influenceStart: 1950, mainGenre: ["Blues"],
    musicExamples: [{ label: "Skjult sang", url: "https://youtu.be/skjultvid01" }] },
  { id: "venter", name: "Venter", status: "pending", metaGenre: "Blues", influenceStart: 1950, mainGenre: ["Blues"] },
];

const GENRE_DESCS = {
  Blues: { main: { description: "Den grunnleggende tradisjonen.", era: "ca. 1900", activeFrom: 1900, kilder: [{ text: "Store norske leksikon.", url: "https://snl.no/blues" }], punkter: ["Blåtoner", "AAB-strofe", "Tolv takter"] },
    story: { body: "*Sjangertre-løype: Work songs → Blues*\nHistorien om bluesen." } },
  "Electric blues": { main: { description: "Bluesen etter forsterkeren.", era: "fra midten av 1940-tallet", activeFrom: 1945, activeTo: 1969, lytt: ["Muddy Waters: Rollin' Stone"] } },
  "Classic blues": { sub: { description: "Tidlig kommersiell blues på 1920-tallet." } },
  "Delta blues": { sub: { description: "Fra Mississippi-deltaet.", kilder: [{ text: "Palmer, R. Deep Blues." }] } },
  "Hard bop": { sub: { description: "Bebop med gospel- og bluesfølelse." } },
  Ukjenttag: { sub: { description: "Tagg ingen artist bærer." } },
  "Fiktiv stil": { sub: { description: "Heller ikke en tre-node." } },
};

const DATA = {
  artists: ARTISTER,
  genreDescs: GENRE_DESCS,
  content: {
    varmekart: { heat: { Blues: [2, 4, 4, 4, 4, 3, 2, 2, 2, 2, 2, 2, 2] } },
    rotter: { body: "Røttene.", kilder: [] },
    omHistorie: { body: "Om historie." },
    "instrument-gitar": { body: "Gitarens historie.", kilder: [{ text: "Store norske leksikon.", url: "https://snl.no/gitar" }] },
  },
  decadeDescs: {
    1920: { society: "Prohibition.\nHarlem-renessansen.", tech: "Mikrofonen.", kilder: [{ text: "LoC." }] },
    1950: { society: "Borgerrettsbevegelsen starter.", tech: "Transistorradioen.", kilder: [] },
  },
  techItems: [
    { id: "elgitar", name: "Elektrisk gitar", status: "active", category: "Instrumenter og lydutstyr", inventedYear: 1931, adoptedYear: 1938, adoptedLabel: "Vanlig fra slutten av 1930-tallet.", decade: "1930", description: "Pickup.", kilder: [{ text: "SNL.", url: "https://snl.no/el-gitar" }] },
    { id: "ror", name: "Rørforsterkeren", status: "active", category: "Instrumenter og lydutstyr", inventedYear: 1928, adoptedYear: 1945, decade: "1940", description: "Volum." },
    { id: "transistor", name: "Transistorradioen", status: "active", category: "Kringkasting og spredning", adoptedYear: 1954, decade: "1950", description: "Bærbar." },
    { id: "hendelse", name: "Hendrix på Monterey", status: "active", type: "hendelse", adoptedYear: 1967, decade: "1960", description: "Gitaren brenner." },
    { id: "pending", name: "Venter", status: "pending", adoptedYear: 1955, decade: "1950" },
  ],
};

const STUDENT = { naa: NAA, skjul: { metasjangerhistorier: true, horEtter: true, koblingsbeskrivelser: true, viktighetsgrad: true }, skjulHub: { "sb-rotter": true, "sb-om-historie": true }, punkterSkjult: true };
const LAERER = { naa: NAA, erLaerer: true, skjul: STUDENT.skjul, skjulHub: STUDENT.skjulHub, punkterSkjult: false };

// ---------------------------------------------------------------------------
//  Utvalget
// ---------------------------------------------------------------------------

test("kanoniskVis: bare hefte-typer, tiår uten modus, guiden holdes utenfor", () => {
  assert.equal(kanoniskVis("artist:abc"), "artist:abc");
  assert.equal(kanoniskVis("tiår:1950:tech"), "tiår:1950");
  assert.equal(kanoniskVis("tiår:1950:society"), "tiår:1950");
  assert.equal(kanoniskVis("tiår:1955"), null, "ikke et tiår i DECADES");
  assert.equal(kanoniskVis("side:rotter"), "side:rotter");
  assert.equal(kanoniskVis("side:guide"), null);
  assert.equal(kanoniskVis("side:appGuide"), null);
  // Metasjangeren er heftets egen type (v5.58), ikke en ?vis=-type.
  assert.equal(kanoniskVis("metasjanger:Blues"), "metasjanger:Blues");
  assert.equal(kanoniskVis("metasjanger: Blues "), "metasjanger:Blues");
  assert.equal(kanoniskVis("metasjanger:"), null);
  assert.equal(kanoniskVis("metasjanger:a:b"), null);
  // Et lytteeksempel kan stå i heftet fra v5.77 (lyttelista); resten av
  // skjermflatene kan ikke.
  assert.equal(kanoniskVis("yt:abc123"), "yt:abc123");
  for (const v of ["varmekart", "varmekart:Blues", "tidslinje", "kobling:blues__rnb", "yt", "podkaster", "slektstre", "historie", "artist", "", null, undefined, 42]) {
    assert.equal(kanoniskVis(v), null, String(v));
  }
});

test("normaliserUtvalg: rekkefølgen holdes, duplikater og ugyldige faller bort", () => {
  assert.deepEqual(
    normaliserUtvalg(["sjanger:Blues", "artist:a", "tiår:1950:tech", "sjanger:Blues", "varmekart", { vis: "tiår:1950" }, "artist:a", 7]),
    ["sjanger:Blues", "artist:a", "tiår:1950"],
  );
  assert.deepEqual(normaliserUtvalg(null), []);
});

test("planTilUtvalg: lytteeksempel-stopp blir artisten som eier det, skjermflater hoppes over", () => {
  const stopp = [
    { vis: "store-bildet" }, { vis: "sjanger:Blues", nivaa: 2 }, { vis: "yt:3rd9IaA_uJI" },
    { vis: "artist:bessie" }, { vis: "yt:ukjentvideo" }, "tiår:1950:tech", { vis: "varmekart:Blues" }, { vis: "tech:elgitar" },
  ];
  assert.deepEqual(planTilUtvalg(stopp, ARTISTER), ["sjanger:Blues", "artist:bessie", "tiår:1950", "tech:elgitar"]);
});

test("normaliserLagret tåler alt og gir standardverdier", () => {
  const u = normaliserLagret(null);
  assert.deepEqual(u.valg, []);
  assert.deepEqual(u.fravalg, []);
  assert.equal(u.tittel, "");
  assert.deepEqual(u.deler, STANDARD_DELER);
  assert.deepEqual(u.form, { kompakt: false, rekkefolge: "kronologisk" });
  assert.equal(u.plan, null);
  const v = normaliserLagret({ valg: ["artist:a", "x"], fravalg: ["artist:a", "artist:b", "tull"], tittel: "  En   tittel ", deler: { "artist.bilde": false, ukjent: true }, form: { kompakt: true, rekkefolge: "valgt" }, plan: { id: "p1", tittel: "Time 3" } });
  assert.deepEqual(v.valg, ["artist:a"]);
  assert.deepEqual(v.fravalg, ["artist:a", "artist:b"], "et valg kan stå avhuket i lista (v5.59)");
  assert.equal(v.tittel, "En tittel");
  assert.equal(v.deler["artist.bilde"], false);
  assert.equal(v.deler.ukjent, undefined);
  assert.deepEqual(v.form, { kompakt: true, rekkefolge: "valgt" });
  assert.deepEqual(v.plan, { id: "p1", tittel: "Time 3" });
});

test("tittelen klippes til TITTEL_MAKS tegn", () => {
  assert.equal(normaliserTittel("a".repeat(100)).length, TITTEL_MAKS);
  assert.equal(normaliserTittel(null), "");
});

test("DELER-listen har unike id-er med gruppe-prefiks; artistkortet har virketid, ikke bilde", () => {
  const ider = DELER.flatMap((g) => g.valg.map((v) => v.id));
  assert.equal(new Set(ider).size, ider.length);
  for (const id of ider) assert.match(id, /^(meta|artist|sjanger|tech|tiaar|foran|bak|notater)\.[a-z]+$/);
  assert.ok(ider.includes("artist.virketid"), "tidslinja for virketid er et avhukbart valg (v5.60)");
  assert.ok(ider.includes("artist.bilde"), "bildet er fortsatt et valg");
  assert.equal(STANDARD_DELER["notater.mine"], false, "studentens egne notater kommer bare med når de velges");
});

// ---------------------------------------------------------------------------
//  Sammensetningen
// ---------------------------------------------------------------------------

test("familiene i kuratert rekkefølge, sjangrene kronologisk, artistene under sjangeren sin", () => {
  const m = settSammen(["artist:miles", "artist:muddy", "sjanger:Electric blues", "artist:robert", "sjanger:Blues", "artist:bessie"], DATA, STUDENT);
  assert.deepEqual(m.familier.map((F) => F.navn), ["Blues", "Jazz"]);
  const blues = m.familier[0];
  assert.equal(blues.hodeKort.navn, "Blues", "noden med familiens navn er familiens hode");
  assert.deepEqual(blues.hodeKort.artister.map((a) => a.navn), ["Bessie Smith", "Robert Johnson"], "kronologisk etter innflytelsesår");
  assert.deepEqual(blues.sjangre.map((k) => k.navn), ["Electric blues"]);
  assert.deepEqual(blues.sjangre[0].artister.map((a) => a.navn), ["Muddy Waters"]);
  assert.deepEqual(blues.loseArtister, []);
  const jazz = m.familier[1];
  assert.equal(jazz.hodeKort, null);
  assert.deepEqual(jazz.loseArtister.map((a) => a.navn), ["Miles Davis"], "uten valgt sjangerkort står artisten løst i familien");
  assert.equal(m.tom, false);
  assert.deepEqual(m.mangler, []);
});

test("«som valgt» følger utvalgets rekkefølge i stedet for den kuraterte", () => {
  const m = settSammen(["artist:miles", "artist:muddy", "artist:bessie"], DATA, { ...STUDENT, form: { rekkefolge: "valgt" } });
  assert.deepEqual(m.familier.map((F) => F.navn), ["Jazz", "Blues"]);
  assert.deepEqual(m.familier[1].loseArtister.map((a) => a.navn), ["Muddy Waters", "Bessie Smith"]);
});

test("sjangerkortet: epoke, varmestripe, slektskap og kilder fra data", () => {
  const m = settSammen(["sjanger:Electric blues", "sjanger:Blues"], DATA, STUDENT);
  const blues = m.familier[0].hodeKort;
  // Friteksten «ca. 1900» gjentar bare startåret og utelates (v5.74).
  assert.equal(blues.era, "ca. 1900–i dag");
  assert.equal(blues.apen, true);
  assert.deepEqual(blues.stripe.verdier, [2, 4, 4, 4, 4, 3, 2, 2, 2, 2, 2, 2, 2]);
  assert.ok(blues.relasjoner.fra.length > 0, "vokste ut av røttene");
  assert.ok(blues.relasjoner.til.includes("Electric blues"));
  assert.equal("kilder" in blues, false, "kildene står ikke i heftet (v5.59)");
  const eb = m.familier[0].sjangre[0];
  assert.equal(eb.era, "ca. 1945–1969. fra midten av 1940-tallet");
  assert.deepEqual(eb.relasjoner.fra, ["Blues"]);
  assert.equal("lytt" in eb, false, "«Hør etter» er ikke med i heftet (brukervalg 2026-09-25)");
  assert.deepEqual(blues.punkter, [], "punktene er skjult utenfor presentasjonen");
});

test("læreren får punktene og historien, men heller ikke «Hør etter»; studenten får «skjult» i mangler", () => {
  const l = settSammen(["sjanger:Electric blues", "sjanger:Blues", "historie:Blues", "side:rotter"], DATA, LAERER);
  assert.equal("lytt" in l.familier[0].sjangre[0], false);
  assert.deepEqual(l.familier[0].hodeKort.punkter, ["Blåtoner", "AAB-strofe", "Tolv takter"]);
  assert.equal(l.familier[0].historie.body, "Historien om bluesen.", "løype-linja strippes som i appen");
  assert.equal(l.sider.length, 1);
  assert.deepEqual(l.mangler, []);
  const s = settSammen(["historie:Blues", "side:rotter", "side:omHistorie"], DATA, STUDENT);
  assert.deepEqual(s.mangler.map((x) => x.grunn), ["skjult", "skjult", "skjult"]);
  assert.equal(s.familier.length, 0);
});

test("ordlista: undersjangrene fra artistkortene havner i familien, valgte undersjangre plasseres etter artistene som bærer taggen", () => {
  const m = settSammen(["artist:bessie", "artist:muddy", "undersjanger:Fiktiv stil", "undersjanger:Ukjenttag", "undersjanger:Delta blues"], DATA, STUDENT);
  const blues = m.familier.find((F) => F.navn === "Blues");
  assert.deepEqual(blues.ordliste.map((u) => u.navn), ["Classic blues", "Delta blues"], "alfabetisk; Chicago blues har ingen beskrivelse");
  // Ingen artist bærer taggene, og navnene er ikke tre-noder: den løse bolken bakerst.
  const lose = m.familier[m.familier.length - 1];
  assert.equal(lose.navn, UNDERSJANGRE_LOSE);
  assert.equal(lose.pseudo, true);
  assert.deepEqual(lose.ordliste.map((u) => u.navn), ["Fiktiv stil", "Ukjenttag"]);
  // Avkryssingen «ordliste» gjelder bare de utledede taggene; de valgte står uansett.
  const uten = settSammen(["artist:bessie", "undersjanger:Delta blues"], DATA, { ...STUDENT, deler: { "sjanger.ordliste": false } });
  assert.deepEqual(uten.familier[0].ordliste.map((u) => u.navn), ["Delta blues"]);
});

test("lyttelista nummereres i heftets rekkefølge, og numrene står på kortene", () => {
  const m = settSammen(["artist:muddy", "sjanger:Electric blues", "artist:robert", "sjanger:Blues", "artist:bessie"], DATA, STUDENT);
  assert.deepEqual(m.lytteliste.map((l) => [l.nr, l.artist, l.label]), [
    [1, "Bessie Smith", "St. Louis Blues"], [2, "Robert Johnson", "Cross Road Blues"], [3, "Muddy Waters", "Got My Mojo Working"],
  ]);
  assert.equal(m.familier[0].hodeKort.artister[0].lytte[0].nr, 1);
  assert.equal(m.familier[0].sjangre[0].artister[0].lytte[0].nr, 3);
  const uten = settSammen(["artist:bessie"], DATA, { ...STUDENT, deler: { "bak.lytteliste": false } });
  assert.deepEqual(uten.lytteliste, []);
  assert.equal(uten.familier[0].loseArtister[0].lytte[0].nr, 0);
});

test("kildene er ikke med i heftet (brukervalg 2026-09-25): ingen kilde-del, ingen kilde-felt", () => {
  const m = settSammen(["artist:muddy", "artist:robert", "sjanger:Blues", "tiår:1920", "tech:elgitar", "instrument:Gitar"], DATA, STUDENT);
  assert.equal("kilder" in m, false);
  assert.equal(DELER.flatMap((g) => g.valg).some((v) => v.id === "bak.kilder"), false);
  assert.equal("kilder" in m.familier[0].hodeKort.artister[0], false);
  assert.equal("kilder" in m.bakteppe[0], false);
  assert.equal("kilder" in m.innovasjoner[0], false);
  assert.equal("kilder" in m.instrumenter[0], false);
});

test("bakteppet: tiårene i tidsrekkefølge, utledet av artistene, med innovasjonene i tiåret", () => {
  const m = settSammen(["tiår:1950", "tiår:1920", "artist:muddy", "artist:bessie"], DATA, STUDENT);
  // 1920 og 1950 er valgt; 1930, 1940 og 1960 følger av innflytelsesperiodene.
  assert.deepEqual(m.bakteppe.map((b) => b.tiaar), [1920, 1930, 1940, 1950, 1960]);
  assert.equal("artister" in m.bakteppe[0], false, "«I dette utvalget»-linja er tatt bort (brukervalg 2026-09-25)");
  assert.equal(m.bakteppe[0].samfunn, "Prohibition.\nHarlem-renessansen.");
  assert.deepEqual(m.bakteppe[3].innovasjoner, [{ navn: "Transistorradioen", aar: 1954 }], "hendelser og ventende kort holdes utenfor");
  const uten = settSammen(["tiår:1950"], DATA, { ...STUDENT, deler: { "tiaar.innovasjoner": false, "tiaar.samfunn": false } });
  assert.deepEqual(uten.bakteppe[0].innovasjoner, []);
  assert.equal(uten.bakteppe[0].samfunn, "");
  assert.equal(uten.bakteppe[0].teknologi, "Transistorradioen.");
});

test("innovasjonene etter år, instrumentene i seksjonens rekkefølge, sidene i fast rekkefølge", () => {
  const m = settSammen(["tech:elgitar", "tech:ror", "instrument:Gitar", "instrument:Vokal", "side:omHistorie", "side:rotter", "tech:pending", "instrument:Tuba"], DATA, LAERER);
  assert.deepEqual(m.innovasjoner.map((t) => [t.navn, t.aar]), [["Elektrisk gitar", 1938], ["Rørforsterkeren", 1945]]);
  // Rekkefølgen er Instrumenter-kortets (INSTRUMENT_TIMELINE_GROUPS), ikke utvalgets.
  assert.deepEqual(m.instrumenter.map((i) => i.tittel), ["Gitarens utvikling", "Vokalens utvikling"]);
  assert.equal(m.instrumenter[1].body, "", "sammendrag uten side er tomt, ikke borte");
  assert.deepEqual(m.sider.map((s) => s.id), ["rotter", "omHistorie"]);
  assert.deepEqual(m.mangler.map((x) => x.vis), ["tech:pending", "instrument:Tuba"]);
});

test("tidslinja: sjangre og artister i heftets rekkefølge, klemt til aksen", () => {
  const m = settSammen(["sjanger:Blues", "artist:bessie", "artist:beyonce"], DATA, STUDENT);
  assert.equal(m.tidslinje.start, 1900);
  assert.equal(m.tidslinje.slutt, NAA + 5);
  assert.deepEqual(m.tidslinje.ticks[0], 1900);
  assert.deepEqual(m.tidslinje.rader.map((r) => [r.navn, r.type, r.fra, r.til, r.apen]), [
    ["Blues", "sjanger", 1900, NAA, true],
    ["Bessie Smith", "artist", 1923, 1933, false],
    ["Robert Johnson", "artist", 1936, 1938, false],
    ["Beyoncé", "artist", 1997, NAA, true],
  ]);
  assert.deepEqual(m.aarsspenn, { fra: 1900, til: 1938, apen: true });
  const uten = settSammen(["artist:bessie"], DATA, { ...STUDENT, deler: { "foran.tidslinje": false } });
  assert.equal(uten.tidslinje, null);
  assert.deepEqual(uten.aarsspenn, { fra: 1923, til: 1933, apen: false }, "årsspennet regnes uansett (tittelen trenger det)");
});

test("skjulte og ventende artister og slettede kort havner i mangler, ikke i heftet", () => {
  const m = settSammen(["artist:skjult", "artist:venter", "artist:finnesikke", "sjanger:Finnes ikke", "undersjanger:Chicago blues"], DATA, STUDENT);
  assert.equal(m.familier.length, 0);
  assert.deepEqual(m.mangler.map((x) => x.vis), ["artist:skjult", "artist:venter", "artist:finnesikke", "sjanger:Finnes ikke", "undersjanger:Chicago blues"]);
  assert.equal(m.tom, false, "utvalget er ikke tomt, det mangler bare innhold");
});

test("artistkortet: levetid, innflytelse, verk etter år, spennet til virketidslinja, bilde med kreditering uten «Foto:»", () => {
  const m = settSammen(["artist:bessie"], DATA, STUDENT);
  const k = m.familier[0].loseArtister[0];
  assert.equal(k.levetid, "1894–1937");
  assert.equal(k.fakta.innflytelse, "ca. 1923–1933");
  assert.deepEqual(k.verk.map((w) => w.tittel), ["Downhearted Blues", "St. Louis Blues"]);
  assert.deepEqual(k.span, { start: 1923, end: 1933, open: false }, "virketidslinja tegnes av spennet");
  assert.deepEqual(k.bilde, { url: "https://upload.wikimedia.org/wikipedia/commons/d/d0/Bessie.jpg", kreditt: "Wikimedia" });
  assert.deepEqual(k.tiaar, [1920, 1930]);
});

test("tellingene teller hvert valg, og tellingerTekst bøyer riktig", () => {
  const m = settSammen(["sjanger:Blues", "sjanger:Electric blues", "artist:bessie", "tiår:1950", "tech:elgitar", "tech:ror", "undersjanger:Delta blues"], DATA, STUDENT);
  // Sjangrene drar med Robert Johnson og Muddy Waters, artistene drar med
  // tiårene 1920–1960 (v5.58).
  assert.deepEqual(m.tellinger, { metasjangre: 0, sjangre: 2, artister: 3, undersjangre: 1, tiaar: 5, innovasjoner: 2, instrumenter: 0, historier: 0, sider: 0, lytteeksempler: 0, bortvalgt: 0 });
  assert.equal(tellingerTekst(m.tellinger), "2 sjangre · 3 artister · 1 undersjanger · 5 tiår · 2 innovasjoner");
  assert.equal(tellingerTekst({ metasjangre: 1, sjangre: 1, tiaar: 3, instrumenter: 1, historier: 2, sider: 1 }), "1 metasjanger · 1 sjanger · 3 tiår · 1 instrument · 2 historier · 1 side");
  assert.equal(tellingerTekst({}), "");
});

// ---------------------------------------------------------------------------
//  Utvidelsen (brukerens regler 2026-09-25, v5.58)
// ---------------------------------------------------------------------------

const SYNLIGE = ARTISTER.filter(isVisible);

test("utvidUtvalg: en metasjanger drar inn treets sjangre og de synlige artistene, og artistene drar inn tiårene", () => {
  const { kilde, grunnlag } = utvidUtvalg(["metasjanger:Blues"], [], SYNLIGE, NAA, GENRE_DESCS);
  assert.equal(kilde.get("metasjanger:Blues"), "valgt");
  assert.equal(kilde.get("sjanger:Blues"), "metasjanger");
  assert.equal(kilde.get("sjanger:Electric blues"), "metasjanger");
  for (const v of ["artist:bessie", "artist:robert", "artist:muddy"]) assert.equal(kilde.get(v), "metasjanger", v);
  for (const v of ["artist:skjult", "artist:venter", "artist:miles", "artist:beyonce"]) assert.equal(kilde.has(v), false, v);
  assert.deepEqual([...kilde.keys()].filter((v) => v.startsWith("tiår:")), ["tiår:1920", "tiår:1930", "tiår:1940", "tiår:1950", "tiår:1960"]);
  assert.equal(kilde.get("tiår:1950"), "utledet");
  assert.equal(grunnlag, "artister");
  // Rekkefølgen: valgt først, så det metasjangeren drar inn, så tiårene.
  assert.equal([...kilde.keys()][0], "metasjanger:Blues");
});

test("utvidUtvalg: en sjanger drar inn artistene sine, også når den selv fulgte med en metasjanger", () => {
  const { kilde } = utvidUtvalg(["sjanger:Electric blues"], [], SYNLIGE, NAA, GENRE_DESCS);
  assert.equal(kilde.get("artist:muddy"), "sjanger");
  assert.equal(kilde.has("artist:bessie"), false);
  // Miles Davis har to sjangre; en av dem holder.
  const jazz = utvidUtvalg(["sjanger:Cool jazz"], [], SYNLIGE, NAA, GENRE_DESCS).kilde;
  assert.equal(jazz.get("artist:miles"), "sjanger");
});

test("utvidUtvalg: et bortvalg tar ikke posten ut av lista, bare tiårene følger det som er huket på", () => {
  // Avhuket sjanger: artistene står fortsatt i lista (avhuket av huk() i
  // utvalg-modulen), og tiårene følger dem som er huket på.
  const a = utvidUtvalg(["sjanger:Electric blues"], ["sjanger:Electric blues", "artist:muddy"], SYNLIGE, NAA, GENRE_DESCS);
  assert.equal(a.kilde.get("artist:muddy"), "sjanger", "kandidat, så den kan hukes på igjen");
  assert.equal(a.grunnlag, null, "ingen artister eller sjangre huket på: ingen tiår");
  assert.deepEqual([...a.kilde.keys()].filter((v) => v.startsWith("tiår:")), []);
  // Avhuket artist: tiårene hans forsvinner, de andre står.
  const b = utvidUtvalg(["metasjanger:Blues"], ["artist:muddy"], SYNLIGE, NAA, GENRE_DESCS);
  assert.equal(b.kilde.has("artist:muddy"), true);
  assert.deepEqual([...b.kilde.keys()].filter((v) => v.startsWith("tiår:")), ["tiår:1920", "tiår:1930"]);
  // Avhuket metasjanger: alt under står fortsatt i lista.
  const c = utvidUtvalg(["metasjanger:Blues"], ["metasjanger:Blues"], SYNLIGE, NAA, GENRE_DESCS);
  assert.equal(c.kilde.has("sjanger:Electric blues"), true);
  assert.equal(c.kilde.has("artist:bessie"), true);
});

test("barnAv: det en avkryssing tar med seg", () => {
  const meta = barnAv("metasjanger:Blues", SYNLIGE);
  for (const v of ["sjanger:Blues", "sjanger:Electric blues", "sjanger:Blues rock", "artist:bessie", "artist:robert", "artist:muddy"]) assert.ok(meta.includes(v), v);
  assert.equal(meta.includes("artist:miles"), false);
  assert.deepEqual(barnAv("sjanger:Electric blues", SYNLIGE), ["artist:muddy"]);
  assert.deepEqual(barnAv("sjanger:Blues", SYNLIGE), ["artist:bessie", "artist:robert"]);
  assert.deepEqual(barnAv("artist:bessie", SYNLIGE), []);
  assert.deepEqual(barnAv("tiår:1950", SYNLIGE), []);
  assert.deepEqual(barnAv("sjanger:Finnes ikke", SYNLIGE), []);
});

test("utvidUtvalg: uten artister i utvalget kommer tiårene fra sjangrenes perioder", () => {
  const { kilde, grunnlag } = utvidUtvalg(["sjanger:Electric blues"], ["artist:muddy"], SYNLIGE, NAA, GENRE_DESCS);
  assert.equal(grunnlag, "sjangre");
  assert.deepEqual([...kilde.keys()].filter((v) => v.startsWith("tiår:")), ["tiår:1940", "tiår:1950", "tiår:1960"], "1945–1969");
  // Blues uten sluttår: fra 1900 til i dag.
  const aapen = utvidUtvalg(["sjanger:Blues"], ["artist:bessie", "artist:robert"], SYNLIGE, NAA, GENRE_DESCS).kilde;
  assert.equal([...aapen.keys()].filter((v) => v.startsWith("tiår:")).length, 13);
});

test("settSammen med bortvalg: heftet uten det bortvalgte, treet med alt", () => {
  const m = settSammen({ valg: ["metasjanger:Blues", "tech:elgitar"], fravalg: ["artist:robert", "tiår:1960"] }, DATA, STUDENT);
  assert.equal(m.tom, false);
  assert.deepEqual(m.familier.map((F) => F.navn), ["Blues"]);
  const blues = m.familier[0];
  assert.deepEqual(blues.hodeKort.artister.map((a) => a.navn), ["Bessie Smith"], "Robert Johnson er huket bort");
  // Frøets Blues-familie har tre noder: Blues, Electric blues og Blues rock.
  assert.deepEqual(blues.sjangre.map((k) => k.navn), ["Electric blues", "Blues rock"]);
  assert.deepEqual(m.bakteppe.map((b) => b.tiaar), [1920, 1930, 1940, 1950], "1960 er huket bort");
  assert.deepEqual(m.tellinger, { metasjangre: 1, sjangre: 3, artister: 2, undersjangre: 0, tiaar: 4, innovasjoner: 1, instrumenter: 0, historier: 0, sider: 0, lytteeksempler: 0, bortvalgt: 2 });
  // Treet
  const F = m.tre.familier[0];
  assert.equal(F.navn, "Blues");
  assert.equal(F.valgt, true);
  assert.equal(F.kanVelges, true);
  assert.deepEqual(F.sjangre.map((k) => [k.navn, k.med, k.kilde]), [["Blues", true, "metasjanger"], ["Electric blues", true, "metasjanger"], ["Blues rock", true, "metasjanger"]]);
  assert.deepEqual(F.sjangre[0].artister.map((a) => [a.navn, a.med, a.kilde]), [["Bessie Smith", true, "metasjanger"], ["Robert Johnson", false, "metasjanger"]]);
  assert.deepEqual(m.tre.tiaar.map((t) => [t.tiaar, t.med, t.kilde]), [[1920, true, "utledet"], [1930, true, "utledet"], [1940, true, "utledet"], [1950, true, "utledet"], [1960, false, "utledet"]]);
  assert.equal(m.tre.grunnlag, "artister");
  assert.deepEqual(m.tre.annet.map((x) => [x.navn, x.type, x.med]), [["Elektrisk gitar", "tech", true]]);
});

test("settSammen: en valgt metasjanger uten noe under seg står i treet, ikke i heftet", () => {
  const m = settSammen({ valg: ["metasjanger:Blues"], fravalg: ["sjanger:Blues", "sjanger:Electric blues", "sjanger:Blues rock", "artist:bessie", "artist:robert", "artist:muddy"] }, DATA, STUDENT);
  assert.deepEqual(m.familier, []);
  assert.equal(m.tre.familier.length, 1);
  assert.equal(m.tre.familier[0].valgt, true);
  assert.equal(m.tre.familier[0].sjangre.every((k) => !k.med), true);
  assert.equal(m.tom, true, "ingenting huket på = tomt hefte, selv om lista har poster");
  assert.equal(foreslaaTittel(m), "Pensumutdrag", "ingenting i heftet gir standardtittelen");
});

test("settSammen: en avhuket metasjanger står i treet som valgt, men ikke med", () => {
  const m = settSammen({ valg: ["metasjanger:Blues"], fravalg: ["metasjanger:Blues", "sjanger:Blues", "sjanger:Electric blues", "sjanger:Blues rock", "artist:bessie", "artist:robert", "artist:muddy"] }, DATA, STUDENT);
  const F = m.tre.familier[0];
  assert.equal(F.valgt, true);
  assert.equal(F.med, false);
  assert.equal(F.sjangre.length, 3, "alt under står igjen som alternativer");
  assert.equal(m.tom, true);
  const paa = settSammen({ valg: ["metasjanger:Blues"], fravalg: [] }, DATA, STUDENT);
  assert.equal(paa.tre.familier[0].med, true);
});

test("settSammen: en ukjent metasjanger havner i mangler, og et valgt tiår står som valgt i treet", () => {
  const m = settSammen({ valg: ["metasjanger:Finnes ikke", "tiår:1950"], fravalg: [] }, DATA, STUDENT);
  assert.deepEqual(m.mangler, [{ vis: "metasjanger:Finnes ikke", grunn: "finnes-ikke" }]);
  assert.deepEqual(m.tre.tiaar, [{ vis: "tiår:1950", tiaar: 1950, med: true, kilde: "valgt" }]);
  assert.equal(m.tre.grunnlag, null);
  assert.deepEqual(m.tre.annet.map((x) => [x.navn, x.grunn]), [["Finnes ikke", "finnes-ikke"]]);
});

test("settSammen: en artist som følger med en metasjanger, men ikke har valgt sjangerkort, står som løs artist", () => {
  const m = settSammen({ valg: ["metasjanger:Blues"], fravalg: ["sjanger:Electric blues", "sjanger:Blues rock"] }, DATA, STUDENT);
  const blues = m.familier[0];
  assert.deepEqual(blues.sjangre, []);
  assert.deepEqual(blues.loseArtister.map((a) => a.navn), ["Muddy Waters"], "Muddy følger metasjangeren selv om sjangeren hans er huket bort");
});

test("heltPensum: metasjangrene i pensumet, røttene, aktive innovasjoner og skrevne instrumentsider", () => {
  const alt = heltPensum(DATA);
  const metaer = alt.filter((v) => v.startsWith("metasjanger:")).map((v) => v.slice(12));
  assert.ok(metaer.includes("Blues") && metaer.includes("Jazz"), "pensummetasjangrene er med");
  // Pop og Rock vises overalt fra v6.05 (brukervalg 2026-10-03), også i heftet.
  assert.ok(metaer.includes("Pop") && metaer.includes("Rock"), "Pop og Rock er med");
  assert.equal(metaer[0], "Blues", "appens ene rekkefølge");
  for (const m of metaer) assert.ok(GENEALOGY_META_GENRES.includes(m), m);
  for (const n of GENEALOGY_ROOT_GENRES) assert.ok(alt.includes(`sjanger:${n.l}`), `roten ${n.l}`);
  assert.deepEqual(alt.filter((v) => v.startsWith("tech:")), ["tech:elgitar", "tech:ror", "tech:transistor", "tech:hendelse"], "ventende kort er ikke med");
  assert.deepEqual(alt.filter((v) => v.startsWith("instrument:")), ["instrument:Gitar"], "bare sammendrag som er skrevet");
  // Alt lar seg sette sammen uten mangler.
  const m = settSammen(alt, DATA, STUDENT);
  assert.deepEqual(m.mangler, []);
  assert.equal(m.familier[0].navn, ROTTER, "røttene først");
});

test("en rot i treet kan skrives ut som sjangerkort, i familien Røtter", () => {
  const rot = GENEALOGY_ROOT_GENRES[0];
  const m = settSammen([`sjanger:${rot.l}`], DATA, STUDENT);
  assert.deepEqual(m.mangler, []);
  assert.equal(m.familier.length, 1);
  assert.equal(m.familier[0].navn, ROTTER);
  assert.equal(m.familier[0].sjangre[0].navn, rot.f || rot.l);
});

// ---------------------------------------------------------------------------
//  Tittelforslaget (brukerens regler 2026-09-25)
// ---------------------------------------------------------------------------

test("tittel: kjøreplanens tittel går foran alt", () => {
  const m = settSammen(["artist:bessie", "artist:miles"], DATA, STUDENT);
  assert.equal(foreslaaTittel(m, { planTittel: "  Time 4: fra Delta til Chicago " }), "Time 4: fra Delta til Chicago");
});

test("tittel: én metasjanger med årsspenn", () => {
  assert.equal(foreslaaTittel(settSammen(["artist:bessie", "artist:muddy"], DATA, STUDENT)), "Blues 1923–1964");
  assert.equal(foreslaaTittel(settSammen(["sjanger:Blues", "artist:bessie"], DATA, STUDENT)), "Blues fra 1900", "åpent sluttår gir «fra»");
  assert.equal(foreslaaTittel(settSammen(["artist:beyonce"], DATA, STUDENT)), "R&B fra 1997");
  assert.equal(foreslaaTittel(settSammen(["undersjanger:Delta blues"], DATA, STUDENT)), "Blues", "uten årstall bare navnet");
});

test("tittel: flere metasjangre listes, høyst tre", () => {
  assert.equal(foreslaaTittel(settSammen(["artist:miles", "artist:bessie"], DATA, STUDENT)), "Blues og Jazz");
  assert.equal(foreslaaTittel(settSammen(["artist:miles", "artist:bessie", "artist:beyonce"], DATA, STUDENT)), "Blues, Jazz og R&B");
  const fire = settSammen(["artist:miles", "artist:bessie", "artist:beyonce", "undersjanger:Ukjenttag"], DATA, STUDENT);
  // Den løse undersjanger-bolken teller ikke som metasjanger.
  assert.equal(foreslaaTittel(fire), "Blues, Jazz og R&B");
  const modell = { familier: [{ navn: "Blues" }, { navn: "Jazz" }, { navn: "R&B" }, { navn: "Gospel" }, { navn: "Country" }], bakteppe: [] };
  assert.equal(foreslaaTittel(modell), "Blues, Jazz, R&B og 2 til");
});

test("tittel: bare tiår, bare innovasjoner, ellers «Pensumutdrag»", () => {
  assert.equal(foreslaaTittel(settSammen(["tiår:1950"], DATA, STUDENT)), "1950-tallet");
  assert.equal(foreslaaTittel(settSammen(["tiår:1950", "tiår:1920"], DATA, STUDENT)), "1920- og 1950-tallet");
  assert.equal(foreslaaTittel({ familier: [], bakteppe: [{ tiaar: 1950 }, { tiaar: 1960 }, { tiaar: 1970 }] }), "1950-, 1960- og 1970-tallet");
  assert.equal(foreslaaTittel(settSammen(["tech:elgitar"], DATA, STUDENT)), "Innovasjoner");
  assert.equal(foreslaaTittel(settSammen(["instrument:Gitar"], DATA, STUDENT)), "Instrumentene");
  assert.equal(foreslaaTittel(settSammen([], DATA, STUDENT)), "Pensumutdrag");
  assert.equal(foreslaaTittel(null), "Pensumutdrag");
});

// ---------------------------------------------------------------------------
//  v5.74: koblingstekster, sideanslag, kjøreplan av heftet, små hefter
// ---------------------------------------------------------------------------
import { anslagSider, planFraModell, LITEN_GRENSE, pensumMetasjangre } from "../../js/utskrift/utskrift-modell.js";
import { GENEALOGY, edgeKey } from "../../js/sjangre/genre-model.js";

test("koblingstekster: av som standard, med for læreren når valget er på, aldri for studenter mens flagget står", () => {
  assert.equal(STANDARD_DELER["sjanger.koblinger"], false, "et tillegg læreren velger til");
  const n = GENEALOGY.find((x) => x.l === "Electric blues");
  assert.ok(n && n.p.length, "Electric blues har en forelder i frøet");
  const forelder = n.p[0];
  const edgeDescs = { [edgeKey(forelder, n.id)]: { description: "Forsterkeren kom til bluesen." } };
  const data = { ...DATA, edgeDescs };
  const kortI = (m) => m.familier[0].sjangre[0] || m.familier[0].hodeKort;
  assert.deepEqual(kortI(settSammen(["sjanger:Electric blues"], data, { ...LAERER })).koblinger, [], "valget er av som standard");
  const med = kortI(settSammen(["sjanger:Electric blues"], data, { ...LAERER, deler: { "sjanger.koblinger": true } }));
  assert.equal(med.koblinger.length, 1);
  assert.equal(med.koblinger[0].etikett, "Vokste ut av");
  assert.equal(med.koblinger[0].tekst, "Forsterkeren kom til bluesen.");
  assert.equal(med.koblinger[0].vis, `kobling:${edgeKey(forelder, n.id)}`);
  const student = kortI(settSammen(["sjanger:Electric blues"], data, { ...STUDENT, deler: { "sjanger.koblinger": true } }));
  assert.deepEqual(student.koblinger, [], "flagget koblingsbeskrivelser holder tekstene ute for studenter");
});

test("anslagSider: grovt anslag fra tellingene, målt mot Blues-heftet", () => {
  assert.equal(anslagSider({}), 0);
  assert.equal(anslagSider({ artister: 1 }), 2);
  const blues = anslagSider({ metasjangre: 1, sjangre: 3, artister: 25, tiaar: 12 });
  assert.ok(blues >= 22 && blues <= 26, `Blues ≈ 24 sider, fikk ${blues}`);
});

test("planFraModell: heftets kort som stopp i heftets rekkefølge, hvert mål én gang", () => {
  const m = settSammen(["metasjanger:Blues", "tech:elgitar", "tiår:1950"], DATA, { ...LAERER });
  const stopp = planFraModell(m).map((s) => s.vis);
  assert.equal(stopp[0], "sjanger:Blues", "familiens hode først");
  assert.ok(stopp.includes("artist:bessie"));
  assert.ok(stopp.includes("tech:elgitar"));
  assert.ok(stopp.includes("tiår:1950:society"), "tiårene får samfunnsvisningen");
  assert.equal(new Set(stopp).size, stopp.length, "hvert mål én gang");
  assert.ok(stopp.indexOf("sjanger:Blues") < stopp.indexOf("artist:bessie"), "sjangeren står før artistene sine");
  assert.deepEqual(planFraModell(null), []);
});

test("liten: høyst LITEN_GRENSE kort gir kompakt forside uten egen innholdsfortegnelse", () => {
  assert.equal(LITEN_GRENSE, 3);
  const ett = settSammen(["artist:bessie"], DATA, { ...STUDENT });
  assert.equal(ett.kort, 1, "tiårene hun drar inn teller ikke");
  assert.equal(ett.tellinger.tiaar, 2);
  assert.equal(ett.liten, true);
  assert.equal(settSammen(["metasjanger:Blues"], DATA, { ...STUDENT }).liten, false);
});

test("lytteliste bærer YouTube-ID-en til «Spill hele lista»", () => {
  const m = settSammen(["artist:robert", "artist:muddy"], DATA, { ...STUDENT });
  assert.deepEqual(m.lytteliste.map((l) => l.video), ["GtDlZdhHRCI", "-SBmury81Ws"]);
});

test("pensumMetasjangre: appens rekkefølge med Pop og Rock, delt av «Velg alt» og hurtigvalgene", () => {
  const metaer = pensumMetasjangre();
  assert.ok(metaer.includes("Blues"));
  assert.ok(metaer.includes("Pop") && metaer.includes("Rock"), "Pop og Rock vises overalt fra v6.05");
  assert.equal(new Set(metaer).size, metaer.length);
  for (const m of metaer) assert.ok(heltPensum(DATA).includes(`metasjanger:${m}`));
});

// ---------------------------------------------------------------------------
//  Lytteeksempler i heftet (v5.77, brukerbestilling 2026-09-27)
// ---------------------------------------------------------------------------

test("kanoniskVis: et lytteeksempel mister spilleliste og starttid, og står én gang", () => {
  assert.equal(kanoniskVis("yt:GtDlZdhHRCI"), "yt:GtDlZdhHRCI");
  assert.equal(kanoniskVis("yt:GtDlZdhHRCI:PLxyz:30"), "yt:GtDlZdhHRCI", "spillelista og starttiden er skjermting");
  assert.equal(kanoniskVis("yt:GtDlZdhHRCI::90"), "yt:GtDlZdhHRCI");
  assert.equal(kanoniskVis("yt:"), null);
  assert.deepEqual(normaliserUtvalg(["yt:GtDlZdhHRCI:PLxyz", "yt:GtDlZdhHRCI", "artist:robert"]), ["yt:GtDlZdhHRCI", "artist:robert"]);
  assert.equal(utvidUtvalg(["yt:GtDlZdhHRCI"], [], ARTISTER, NAA, GENRE_DESCS).kilde.get("yt:GtDlZdhHRCI"), "valgt");
  assert.deepEqual(barnAv("yt:GtDlZdhHRCI", ARTISTER), [], "et lytteeksempel drar ingenting med seg");
});

test("settSammen: et valgt lytteeksempel uten artisten blir en linje i lyttelista, et lite hefte og ett stopp", () => {
  const m = settSammen(["yt:GtDlZdhHRCI"], DATA, STUDENT);
  assert.equal(m.tom, false);
  assert.deepEqual(m.familier, []);
  assert.deepEqual(m.bakteppe, [], "ingen tiår utledes av et lytteeksempel");
  assert.deepEqual(m.lytteliste, [{
    nr: 1, artist: "Robert Johnson", label: "Cross Road Blues", year: 1937, performanceYear: null,
    url: "https://www.youtube.com/watch?v=GtDlZdhHRCI", video: "GtDlZdhHRCI", vis: "yt:GtDlZdhHRCI", valgt: true,
  }]);
  assert.equal(m.tellinger.lytteeksempler, 1);
  assert.equal(tellingerTekst(m.tellinger), "1 lytteeksempel");
  assert.equal(m.kort, 0);
  assert.equal(m.liten, true, "ingen kort: kompakt forside");
  assert.deepEqual(m.tre.annet.map((x) => [x.navn, x.type, x.med]), [["Cross Road Blues (Robert Johnson)", "yt", true]]);
  assert.deepEqual(m.mangler, []);
  assert.deepEqual(planFraModell(m), [{ vis: "yt:GtDlZdhHRCI" }]);
  assert.equal(foreslaaTittel(m), "Lytteeksempler");
  assert.equal(anslagSider(m.tellinger), 1);
  assert.equal(anslagSider({ lytteeksempler: 0 }), 0);
});

test("settSammen: er artisten med, står eksempelet én gang, og de valgte kommer sist med merke", () => {
  const m = settSammen(["artist:robert", "yt:GtDlZdhHRCI", "yt:-SBmury81Ws"], DATA, STUDENT);
  // Robert Johnsons eget eksempel er alt med; Muddy Waters' kommer i tillegg.
  assert.deepEqual(m.lytteliste.map((l) => [l.nr, l.artist, l.label, !!l.valgt]),
    [[1, "Robert Johnson", "Cross Road Blues", false], [2, "Muddy Waters", "Got My Mojo Working", true]]);
  assert.equal(m.tellinger.lytteeksempler, 2, "begge er valgt, selv om det ene faller sammen med kortet");
  assert.equal(m.tellinger.artister, 1);
  assert.deepEqual(planFraModell(m).map((s) => s.vis), ["artist:robert", "tiår:1930:society", "yt:-SBmury81Ws"], "kortet og tiåret først, det løse eksempelet sist");
  assert.notEqual(foreslaaTittel(m), "Lytteeksempler", "heftet har kort");
});

test("settSammen: et valgt lytteeksempel står selv om lyttelista er huket av, men ikke når det selv er huket bort", () => {
  const uten = settSammen(["artist:robert", "yt:-SBmury81Ws"], DATA, { ...STUDENT, deler: { "bak.lytteliste": false } });
  assert.deepEqual(uten.lytteliste.map((l) => [l.label, !!l.valgt]), [["Got My Mojo Working", true]], "kortets egne faller bort, valget står");
  const bort = settSammen({ valg: ["yt:-SBmury81Ws"], fravalg: ["yt:-SBmury81Ws"] }, DATA, STUDENT);
  assert.deepEqual(bort.lytteliste, []);
  assert.deepEqual(bort.tre.annet.map((x) => [x.type, x.med]), [["yt", false]], "står igjen avhuket i lista");
  assert.equal(bort.tellinger.lytteeksempler, 0);
  assert.equal(bort.tellinger.bortvalgt, 1);
  assert.equal(bort.tom, true, "alt i utvalget er huket bort: heftet er tomt, som for et bortvalgt kort");
});

test("settSammen: et lytteeksempel ingen synlig artist har, havner i mangler", () => {
  const m = settSammen(["yt:finnesikke1", "yt:skjultvid01"], DATA, STUDENT);
  assert.deepEqual(m.lytteliste, []);
  assert.deepEqual(m.mangler, [{ vis: "yt:finnesikke1", grunn: "finnes-ikke" }, { vis: "yt:skjultvid01", grunn: "skjult" }]);
  assert.equal(m.tellinger.lytteeksempler, 0);
  assert.deepEqual(m.tre.annet.map((x) => [x.type, x.grunn]), [["yt", "finnes-ikke"], ["yt", "skjult"]]);
});

// --- Historien om metasjangeren (v6.42, brukerbestilling 2026-10-06) ---------

test("«Historien om metasjangeren»: av som standard, først i kapitlet når den er på", () => {
  assert.equal(STANDARD_DELER["meta.historie"], false);
  const av = settSammen(["metasjanger:Blues"], DATA, LAERER);
  assert.equal(av.familier[0].historie, null);
  const paa = settSammen({ valg: ["metasjanger:Blues"], deler: { "meta.historie": true } }, DATA, { ...LAERER, deler: { "meta.historie": true } });
  assert.equal(paa.familier[0].historie.body, "Historien om bluesen.", "løype-linja strippes");
  assert.equal(paa.familier[0].historie.vis, "historie:Blues");
  assert.equal(paa.tellinger.historier, 1, "teller med i sideanslaget");
  assert.equal(paa.historierOk, true);
});

test("«Historien om metasjangeren» gjelder også et kapittel med bare noen artister, og aldri for studenten", () => {
  const deler = { "meta.historie": true };
  const l = settSammen(["artist:bessie"], DATA, { ...LAERER, deler });
  assert.equal(l.familier.find((F) => F.navn === "Blues").historie.navn, "Blues");
  const s = settSammen(["metasjanger:Blues"], DATA, { ...STUDENT, deler });
  assert.equal(s.familier[0].historie, null);
  assert.equal(s.historierOk, false, "panelet skjuler valget");
  assert.equal(s.tellinger.historier, 0);
});

test("en historie valgt som eget kort står én gang, også med valget på", () => {
  const m = settSammen(["historie:Blues", "metasjanger:Blues"], DATA, { ...LAERER, deler: { "meta.historie": true } });
  assert.equal(m.familier.filter((F) => F.historie).length, 1);
  assert.equal(m.tellinger.historier, 1);
});

// Audit v5.93 funn 1: å huke av en hel metasjanger skal ta alt utvidelsen la
// til, også artister med en annen metasjanger som har en sjanger i familien
// (Sheila E. og Louis Jordan sto igjen avkrysset under Jazz). alleUnder er
// samme mengde som utvidUtvalg, og bortvalget bruker den.
test("alleUnder: metasjangeren tar med artistene i sjangrene sine, uansett metasjanger", () => {
  const gjest = { id: "gjest", name: "Gjest", status: "active", metaGenre: "R&B", mainGenre: ["Electric blues"], subGenre: [] };
  const artister = [...SYNLIGE, gjest];
  assert.ok(!barnAv("metasjanger:Blues", artister).includes("artist:gjest"), "barnAv er bare første ledd");
  const under = alleUnder("metasjanger:Blues", artister);
  assert.ok(under.includes("artist:gjest"));
  const utvidet = [...utvidUtvalg(["metasjanger:Blues"], [], artister).kilde.keys()].filter((v) => !v.startsWith("tiår:"));
  for (const v of utvidet) if (v !== "metasjanger:Blues") assert.ok(under.includes(v), `${v} mangler i alleUnder`);
  assert.deepEqual(alleUnder("sjanger:Electric blues", artister).sort(), ["artist:gjest", "artist:muddy"]);
});

// Audit v5.93 funn 3: en avhuket metasjanger telles ikke med.
test("tellingen av metasjangre tar ikke med de avhukede", () => {
  const m = settSammen({ valg: ["metasjanger:Blues"], fravalg: ["metasjanger:Blues"] }, { artists: SYNLIGE, genreDescs: {}, decadeDescs: {}, techItems: [], content: {}, edgeDescs: {} });
  assert.equal(m.tellinger.metasjangre, 0);
  const med = settSammen({ valg: ["metasjanger:Blues"], fravalg: [] }, { artists: SYNLIGE, genreDescs: {}, decadeDescs: {}, techItems: [], content: {}, edgeDescs: {} });
  assert.equal(med.tellinger.metasjangre, 1);
});

// Audit v5.93 funn 7: utvalget har et tak og dedupliseres i ett gjennomløp.
test("normaliserUtvalg: tak på antall poster, duplikater fjernet, rekkefølgen beholdt", async () => {
  const { UTVALG_MAKS } = await import("../../js/utskrift/utskrift-modell.js");
  assert.deepEqual(normaliserUtvalg(["artist:b", "artist:a", "artist:b"]), ["artist:b", "artist:a"]);
  const mange = Array.from({ length: UTVALG_MAKS + 500 }, (_, i) => `artist:x${i}`);
  const t0 = Date.now();
  assert.equal(normaliserUtvalg(mange).length, UTVALG_MAKS);
  assert.ok(Date.now() - t0 < 500, "lineær, ikke kvadratisk");
});

// Audit v5.93 funn 8: søket på utskriftssiden tilbyr bare artister som kan stå
// i heftet, også for læreren.
test("utskriftssøket indekserer bare synlige artister", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../../js/utskrift.js", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("function hentIndeks()"), src.indexOf("const MAKS_TREFF"));
  assert.match(fn, /const artister = s\.artists\.filter\(isVisible\);/);
  assert.match(fn, /byggIndeks\(\{ \.\.\.s, artists: artister \}/);
});
