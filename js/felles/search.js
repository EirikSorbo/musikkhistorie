// ============================================================================
//  SØK — én indeks over alt innholdet i appen
// ----------------------------------------------------------------------------
//  Bygger en flat liste over ALT som er skrevet i pensumet — artister,
//  lytteeksempler, sjangre, undersjangre, sjangerhistorier, metasjanger-oversikter, innovasjonskort,
//  tiårstekster, innholdssider, instrumentsammendrag, sjangerkoblinger,
//  plateselskaper og podkaster — og rangerer treff i
//  den. Hver post bærer med seg hvordan den åpnes (`apne`), så visningen bare
//  sender payloaden videre til ruteren i explore-search.js. Samme grep som
//  Referanser-kortet bruker for sine `opphav`.
//
//  Indeksen er en AVLEDNING av det som allerede ligger i minnet og bygges på
//  nytt ved hvert søk. Da kan den ikke bli utdatert etter en lærer-redigering,
//  og den koster ingenting å holde ved like: hele pensumet er noen hundre
//  poster, og normaliseringen under kjører på under et millisekund per bygg.
//
//  DOM-fri og avhengighetsfattig (limits + genre-model + story-format + util,
//  og ytMaal fra presentasjon-modell), så modulen kan enhetstestes i Node.
// ============================================================================

import { INSTRUMENT_TIMELINE_GROUPS, INSTRUMENT_TITLE, instrumentPageId, isVisible, instrumenterFor, DECADES } from "./limits.js";
import { GENEALOGY, GENEALOGY_ROOT_GENRES, genreNodeById, findTreeGenreNode, edgeExists } from "../sjangre/genre-model.js";
import { storyOrder, storyFor, pageFor } from "./story-format.js";
import { escapeHtml } from "./util.js";
import { alleSelskaper, plateselskapSideId } from "./plateselskaper.js";
import { erSjekket } from "./sjekket.js";
import { guideForStudent } from "./guide-deler.js";
import { guideDelSynlig } from "./feature-flags.js";
import { ytMaal, VISNING_NAVN } from "../visning/presentasjon-modell.js";
import { TECH_CATEGORIES } from "../ui/ui-tech.js";

// Etikettene som vises på treffene. Nøkkelen er postens `type`.
export const TYPE_LABEL = {
  artist: "Artist",
  lytteeksempel: "Lytteeksempel",
  sjanger: "Sjanger",
  rot: "Rot",
  undersjanger: "Undersjanger",
  historie: "Sjangerhistorie",
  tech: "Innovasjon",
  hendelse: "Hendelse",
  samfunn: "Samfunn",
  teknologi: "Teknologi",
  side: "Innholdsside",
  instrument: "Instrument",
  kobling: "Sjangerkobling",
  podkast: "Podkast",
  oversikt: "Metasjanger",
  galleri: "Artistgalleri",
  plateselskap: "Plateselskap",
  slide: "Slide",
  quiz: "Quiz",
  musikk: "Musikk",
  visning: "Visning",
};

// Overskriften over en gruppe treff.
export const TYPE_FLERTALL = {
  artist: "Artister",
  lytteeksempel: "Lytteeksempler",
  sjanger: "Sjangre",
  rot: "Røtter",
  undersjanger: "Undersjangre",
  historie: "Sjangerhistorier",
  tech: "Innovasjoner",
  hendelse: "Hendelser",
  samfunn: "Samfunn",
  teknologi: "Teknologi",
  side: "Innholdssider",
  instrument: "Instrumenter",
  kobling: "Sjangerkoblinger",
  podkast: "Podkaster",
  oversikt: "Metasjangre",
  galleri: "Artistgallerier",
  plateselskap: "Plateselskaper",
  slide: "Slides",
  quiz: "Quizer",
  musikk: "Musikk",
  visning: "Visninger",
};

// Uavgjort mellom to grupper med like sterkt beste-treff: det man oftest leter
// etter først.
export const TYPE_ORDER = [
  "artist", "lytteeksempel", "oversikt", "sjanger", "rot", "undersjanger", "tech", "hendelse",
  "historie", "galleri", "side", "instrument", "plateselskap", "samfunn", "teknologi", "musikk", "kobling", "podkast", "slide", "quiz", "visning",
];

const SIDE_TITTEL = { rotter: "Røtter før 1910", omHistorie: "Om historie", appGuide: "Slik bruker du appen" };

// Søket skal ikke bry seg om store bokstaver eller aksenter: «beyonce» skal
// finne «Beyoncé», og «rock’n’roll» skal finne «Rock'n'roll». Norske æ/ø/å er
// EGNE bokstaver og står med vilje igjen — de skal ikke bli a/o/a, det ville
// gjort «lås» til «las».
//
// Oppslagstabell og ikke normalize("NFD"): denne må være ÉN-TIL-ÉN i lengde.
// Utdraget under finner posisjoner i den normaliserte kopien og skjærer i
// originalen, og et tegn som ble til to hadde forskjøvet alt etter seg.
const AKSENT_FRA = "áàâäãéèêëíìîïóòôöõúùûüýÿñçÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÝÑÇ";
const AKSENT_TIL = "aaaaaeeeeiiiiooooouuuuyyncaaaaaeeeeiiiiooooouuuuync";
const AKSENT_RE = new RegExp(`[${AKSENT_FRA}’´\`]`, "g");
const AKSENT_MAP = new Map([...AKSENT_FRA].map((c, i) => [c, AKSENT_TIL[i]]));

export function normaliser(s) {
  return String(s || "")
    .replace(AKSENT_RE, (c) => AKSENT_MAP.get(c) || "'")
    .toLowerCase();
}

// Søkeordene: mellomrom skiller, og ALLE må finnes i posten (OG-søk). Tomt
// eller ett enkelt tegn gir ingen søk — da ville halve pensumet vært et treff.
export function delOppSok(q) {
  return normaliser(q).split(/\s+/).filter((t) => t.length > 0);
}

const MIN_LENGDE = 2;

const byggNokkel = (apne) => [apne.hva, apne.id || ""].join(":");

function post(type, id, tittel, sti, biter, apne) {
  const tekst = biter.filter(Boolean).map((b) => String(b).trim()).filter(Boolean).join(" · ");
  return { type, id, tittel, sti, tekst, apne, nTittel: normaliser(tittel), nTekst: normaliser(tekst) };
}

// ---------------------------------------------------------------------------
//  INDEKSEN
// ---------------------------------------------------------------------------
//  `skjul` er studentvisningens midlertidige brytere (feature-flags.js), og
//  `skjulHub` de samme bryterne for kortene inne i «Det store bildet». Et
//  treff som fører til en flate studenten ikke kan åpne, skal ikke være der:
//  søket ville ellers vært en bakvei rundt akkurat de bryterne.
export function byggIndeks(state = {}, { erLærer = false, skjul = {}, skjulHub = {}, visningsflater = false } = {}) {
  const ut = [];
  const artists = state.artists || [];
  const genreDescs = state.genreDescs || {};
  const content = state.content || {};

  // --- Artister -------------------------------------------------------------
  // Læreren søker i HELE samlingen (også skjulte kort og forslag som venter —
  // det er hen som behandler dem); studenten kun i det som faktisk vises.
  const synlige = erLærer ? artists : artists.filter(isVisible);
  for (const a of synlige) {
    const verk = (a.keyWorks || []).map((w) => w && w.title).filter(Boolean);
    // Lytteeksemplenes tittel heter `label` (v6.41: indeksen leste `title`,
    // som eksemplene aldri har hatt, så titlene var ikke søkbare).
    // Et eksempel som også er et sentralt verk, står bare én gang.
    const verkSett = new Set(verk.map(normaliser));
    const eks = (a.musicExamples || []).map((m) => m && m.label)
      .filter((t) => t && !verkSett.has(normaliser(t)));
    ut.push(post("artist", a.id, a.name || "(uten navn)",
      [a.metaGenre, ...instrumenterFor(a)].filter(Boolean).join(" · "),
      [a.description, a.geography, a.recordLabel, a.metaGenre,
        (a.mainGenre || []).join(", "), (a.subGenre || []).join(", "), instrumenterFor(a).join(", "),
        verk.join(", "), eks.join(", ")],
      { hva: "artist", id: a.id }));
  }

  // --- Lytteeksemplene (v6.41, brukerbestilling 2026-10-06) -----------------
  // Hvert eksempel er et eget treff, med tittelen som overskrift og artisten
  // ved siden av. En YouTube-video spilles direkte (yt-målet, samme som et
  // kjøreplan-stopp, med starttidspunktet), så treffet også kan bli et stopp i
  // Visning-editoren. Andre lenker åpner artistkortet. Samme video hos flere
  // artister gir ett treff med alle navnene. Søk på artisten eller sjangeren
  // finner eksemplene også, men da veier tittelen ingenting.
  const eksempler = new Map();
  for (const a of synlige) {
    for (const m of a.musicExamples || []) {
      const tittel = String(m?.label || "").trim();
      if (!tittel || !m.url) continue;
      const yt = ytMaal(m.url);
      const nokkel = yt?.video || m.url;
      const funnet = eksempler.get(nokkel);
      if (funnet) { if (a.name && !funnet.navn.includes(a.name)) funnet.navn.push(a.name); continue; }
      eksempler.set(nokkel, { tittel, m, yt, a, navn: a.name ? [a.name] : [] });
    }
  }
  for (const [nokkel, e] of eksempler) {
    const navn = e.navn.join(", ");
    ut.push(post("lytteeksempel", nokkel, e.tittel, navn,
      [e.m.genre, e.m.year, navn],
      e.yt?.video
        ? { hva: "yt", id: e.yt.video, modus: e.yt.list || "", ekstra: e.yt.start ? String(e.yt.start) : "" }
        : { hva: "artist", id: e.a.id }));
  }

  // --- Slides (v7.06) ---------------------------------------------------------
  // Lærerens egne sider i visningen. Lista kommer fra slides.js og er tom for alle
  // andre enn en innlogget lærer, så studentene aldri får dem som treff. De kan
  // også bli stopp i en kjøreplan (slide:<id>).
  for (const sl of state.slides || []) {
    ut.push(post("slide", sl.id, sl.tittel, "Slide", [sl.innhold], { hva: "slide", id: sl.id }));
  }

  // --- Quizene (v7.67) --------------------------------------------------------
  // Alle quizene for læreren (treffet åpner spillet i timen), bare de åpne for
  // studentene (v7.68, treffet åpner solo). Et stopp heter quiz:<id>.
  for (const q of state.quizer || []) {
    ut.push(post("quiz", q.id, q.tittel, "Quiz", [q.sjangernavn], { hva: "quiz", id: q.id }));
  }

  // --- Sjangre og røtter (treets noder) -------------------------------------
  // Røttene skilles ut som egen type: de er laget FØR sjangrene, og en student
  // som søker «Ragtime» skal se at det er en rot, ikke en sjanger. SAMME
  // definisjon som boblene i Røtter-kortet (GENEALOGY_ROOT_GENRES) — «mangler
  // metasjanger» alene ville kalt Reggae en rot her og en sjanger der.
  const erRot = new Set(GENEALOGY_ROOT_GENRES.map((n) => n.id));
  for (const n of GENEALOGY) {
    const d = (genreDescs[n.l] && genreDescs[n.l].main) || (genreDescs[n.f] && genreDescs[n.f].main) || {};
    ut.push(post(erRot.has(n.id) ? "rot" : "sjanger", n.l, n.f || n.l,
      n.g || "Røtter",
      [n.l !== n.f ? n.l : "", d.description, d.era, (erLærer || !skjul.horEtter ? (d.lytt || []).join(", ") : "")],
      { hva: "sjanger", id: n.l }));
  }

  // --- Undersjangre ---------------------------------------------------------
  // Sub-nivået i genreDescriptions, men bare navn som IKKE alt er en tre-node:
  // de står allerede over, og et navn skal gi ett treff, ikke to.
  for (const [navn, g] of Object.entries(genreDescs)) {
    const sub = g && g.sub;
    if (!sub || findTreeGenreNode(navn)) continue;
    ut.push(post("undersjanger", navn, navn, "Undersjanger",
      [sub.description, sub.era], { hva: "undersjanger", id: navn }));
  }

  // --- Sjangerhistorier -----------------------------------------------------
  if (erLærer || !skjul.metasjangerhistorier) {
    for (const meta of storyOrder(genreDescs)) {
      const story = storyFor(meta, genreDescs);
      if (!story) continue;
      ut.push(post("historie", meta, `Historien om ${meta}`, "Metasjanger",
        [story.body], { hva: "historie", id: meta }));
    }
  }

  // --- Metasjanger-oversiktene (v5.94) ---------------------------------------
  // Søkbare for alle fra v6.15 (brukervalg 2026-10-03): oversikten er
  // metasjangerens egen side (S2, åpen for studentene), og uten den ga et søk
  // på «Klubbmusikk» ingenting om metasjangeren. Før sto de bare i Visning-
  // editorens søk (visningsflater), som stopp i en kjøreplan.
  // Teksten (og utdraget i treffet) er familiens sjangre, så et søk på en
  // sjanger også viser hvilken metasjanger den hører til.
  for (const meta of storyOrder(genreDescs)) {
    const sjangre = GENEALOGY.filter((n) => n.g === meta).map((n) => n.f || n.l);
    const liste = sjangre.length > 1 ? `${sjangre.slice(0, -1).join(", ")} og ${sjangre[sjangre.length - 1]}` : sjangre.join("");
    // Tittelen er navnet alene: et søk på «Jazz» skal gi metasjangeren og
    // sjangeren med samme navn som de to første gruppene, ikke metasjangeren
    // bak undersjangre og artister. Ved likt poeng står metasjangeren først
    // (TYPE_ORDER): oversikten samler hele familien.
    ut.push(post("oversikt", meta, meta, "Oversikt over metasjangeren",
      [`Metasjanger${liste ? ` med ${sjangre.length === 1 ? "sjangeren" : "sjangrene"} ${liste}` : ""}`],
      { hva: "oversikt", id: meta }));
  }
  if (visningsflater) {
    for (const meta of storyOrder(genreDescs)) {
      // Artistgalleriene (v5.96), én per sjanger i de aktive familiene. Bare
      // for visningsmodus.
      for (const n of GENEALOGY.filter((x) => x.g === meta)) {
        ut.push(post("galleri", n.l, `Artistgalleri: ${n.f || n.l}`, `Visningsmodus · ${meta}`,
          [n.l, n.f, "galleri bilder"], { hva: "galleri", id: n.l }));
      }
    }
    // Helvisningene og musikkfanen på tiårene (v7.32, brukervalg 2026-11-10):
    // før kunne de bare legges inn med lim-inn-feltet, som er fjernet. Navnene
    // er de samme som på oversikten (VISNING_NAVN), og ordene i teksten er
    // det læreren kan tenkes å skrive.
    const SOKEORD = {
      tidslinje: "tidslinje", himmel: "himmel", referanser: "kilder",
      "store-bildet": "huben", lytt: "lytt spillelister", artister: "alle artistene",
      sjangre: "alle sjangrene", undersjangre: "alle undersjangrene",
    };
    const visning = (tittel, apne, ord = "") => ut.push(post("visning", byggNokkel(apne), tittel, "", [ord], apne));
    for (const [hva, navn] of Object.entries(VISNING_NAVN)) visning(navn, { hva }, SOKEORD[hva]);
    visning("Sjangerhistoriene", { hva: "historie" }, "historier");
    visning("Varmekartet", { hva: "varmekart" }, "varmekart");
    for (const meta of storyOrder(genreDescs)) visning(`Varmekartet: ${meta}`, { hva: "varmekart", id: meta }, "varmekart");
    visning("Teknologioversikten", { hva: "teknologi" }, "innovasjoner");
    for (const k of TECH_CATEGORIES) visning(`Teknologi: ${k}`, { hva: "teknologi", id: k }, "innovasjoner");
    for (const d of DECADES) {
      ut.push(post("musikk", String(d), `${d}-tallet`, "Musikk i tiåret", ["musikk sjangre artister"],
        { hva: "tiår", id: String(d), modus: "musikk" }));
    }
  }

  // --- Innovasjonskort og hendelser ----------------------------------------
  for (const t of state.techItems || []) {
    ut.push(post(t.type === "hendelse" ? "hendelse" : "tech", t.id, t.name || "(uten navn)",
      [t.category, t.instrument].filter(Boolean).join(" · "),
      [t.description, t.category, t.instrument, t.adoptedLabel, t.inventedYear, t.adoptedYear, t.decade],
      { hva: "tech", id: t.id }));
  }

  // --- Tiårstekstene (samfunn og teknologi hver for seg) -------------------
  for (const [id, d] of Object.entries(state.decadeDescs || {})) {
    if (!d) continue;
    if (d.society) {
      ut.push(post("samfunn", id, `${id}-tallet`, "Samfunnsutvikling", [d.society],
        { hva: "tiår", id, modus: "society" }));
    }
    if (d.tech) {
      ut.push(post("teknologi", id, `${id}-tallet`, "Teknologiutvikling", [d.tech],
        { hva: "tiår", id, modus: "tech" }));
    }
  }

  // --- Innholdssidene -------------------------------------------------------
  // Røtter, Om historie og «Slik bruker du appen» nås KUN fra hvert sitt kort i
  // «Det store bildet». Huben er åpen for studentene igjen (v5.17), men de tre
  // kortene er fortsatt skjult, og da skal søket heller ikke føre dit
  // (brukervalg 2026-09-10). Nøklene er kort-id-ene i SKJUL_I_HUBEN.
  const HUB_KORT = { rotter: "sb-rotter", omHistorie: "sb-om-historie", appGuide: "sb-guide" };
  for (const id of ["rotter", "omHistorie", "appGuide"]) {
    if (!erLærer && skjulHub[HUB_KORT[id]]) continue;
    const side = pageFor(id, content);
    if (!side) continue;
    // Bruksveiledningen: studentene søker bare i delene de får se (v6.95).
    const tekst = id === "appGuide" && !erLærer ? guideForStudent(side.body, guideDelSynlig) : side.body;
    ut.push(post("side", id, SIDE_TITTEL[id] || id, "Det store bildet", [tekst],
      { hva: "side", id }));
  }

  // --- Instrumentsammendragene ---------------------------------------------
  for (const gruppe of INSTRUMENT_TIMELINE_GROUPS) {
    const side = pageFor(instrumentPageId(gruppe), content);
    if (!side) continue;
    ut.push(post("instrument", gruppe, INSTRUMENT_TITLE[gruppe] || `Utviklingen av ${gruppe}`,
      "Instrumenter", [side.body], { hva: "instrument", id: gruppe }));
  }

  // --- Plateselskapene (v6.37) ---------------------------------------------
  // Alle selskapene (lista bor i Firestore fra v7.12), også før teksten er
  // skrevet: kortet viser artistene uansett.
  // Skjult for studentene med samme bryter som hubkortet, så søket ikke blir
  // en bakvei rundt den. Skrivemåtene (Volt, Tamla, RCA …) er med i teksten.
  if (erLærer || !skjulHub["sb-plateselskaper"]) {
    for (const p of alleSelskaper(content)) {
      // «Bare sjekket innhold» (v6.89): bare de sjekkede selskapene.
      if (!erLærer && skjul.usjekket && !erSjekket("plateselskaper", p.id)) continue;
      const d = content[plateselskapSideId(p.id)] || {};
      const f = d.fakta || {};
      ut.push(post("plateselskap", p.id, p.navn, "Plateselskap",
        [p.aliaser.filter((a) => a !== p.navn).join(", "), f.sted, f.grunnleggere, f.grunnlagt, d.body],
        { hva: "plateselskap", id: p.id }));
    }
  }

  // --- Sjangerkoblingene (strekene i slektstreet) --------------------------
  if (erLærer || !skjul.koblingsbeskrivelser) {
    for (const [key, e] of Object.entries(state.edgeDescs || {})) {
      if (!e || !e.description) continue;
      // Samme vakt som Referanser og popupen: en kobling treet ikke har,
      // skal ikke være søkbar.
      if (!edgeExists(key)) continue;
      const [fra, til] = String(key).split("__");
      const navn = `${genreNodeById(fra)?.l || fra} → ${genreNodeById(til)?.l || til}`;
      ut.push(post("kobling", key, navn, "Sjangerkobling", [e.description],
        { hva: "kobling", id: key }));
    }
  }

  // --- Podkastepisodene -----------------------------------------------------
  for (const p of state.podcasts || []) {
    ut.push(post("podkast", p.id, p.title || "(uten tittel)", "Podkast",
      [p.description, p.guest, p.host], { hva: "podkast", id: p.id }));
  }

  return ut;
}

// ---------------------------------------------------------------------------
//  RANGERINGEN
// ---------------------------------------------------------------------------
//  Tittel veier tyngst, og et treff som starter et ord veier tyngre enn et
//  midt inne i et: «rock» skal gi Rock'n'roll før Punk rock-beskrivelsen, og
//  ingen av dem skal drukne i en artistbiografi som nevner ordet ti ganger.
function ordstart(hay, i) {
  return i === 0 || !/[a-z0-9æøå]/.test(hay[i - 1]);
}

function poeng(p, termer) {
  let sum = 0;
  for (const t of termer) {
    const iT = p.nTittel.indexOf(t);
    const iB = p.nTekst.indexOf(t);
    if (iT < 0 && iB < 0) return 0;             // OG-søk: alle ord må finnes
    if (iT >= 0) sum += ordstart(p.nTittel, iT) ? 10 : 5;
    if (iB >= 0) {
      sum += ordstart(p.nTekst, iB) ? 3 : 1.5;
      // Flere forekomster teller litt, men med tak: en lang tekst skal ikke
      // kunne kjøpe seg forbi et titteltreff på gjentakelser alene.
      let n = 0, i = iB;
      while ((i = p.nTekst.indexOf(t, i + t.length)) >= 0 && n < 6) n++;
      sum += n * 0.25;
    }
  }
  // Hele søket som én streng i tittelen: den beste formen for treff.
  const helt = termer.join(" ");
  if (p.nTittel === helt) sum += 30;
  else if (p.nTittel.startsWith(helt)) sum += 12;
  return sum;
}

// Treffene, sterkest først, gruppert etter type. Gruppene kommer i rekkefølge
// etter sitt BESTE treff, ikke i en fast typerekkefølge: søker man «grammofon»,
// skal innovasjonskortet med det navnet stå før åtte artister som nevner ordet
// i en biografi. Hele lista følger med per gruppe — visningen bestemmer selv
// hvor mange den viser før «Vis alle».
export function sok(indeks, query) {
  const termer = delOppSok(query);
  if (!termer.length || termer.join("").length < MIN_LENGDE) {
    return { termer: [], grupper: [], totalt: 0, forKort: true };
  }
  const treff = [];
  for (const p of indeks) {
    const s = poeng(p, termer);
    if (s > 0) treff.push({ ...p, score: s });
  }
  treff.sort((a, b) => b.score - a.score || a.tittel.localeCompare(b.tittel, "no"));

  const perType = new Map();
  for (const t of treff) {
    if (!perType.has(t.type)) perType.set(t.type, []);
    perType.get(t.type).push(t);
  }
  const grupper = [...perType.entries()]
    .map(([type, alle]) => ({
      type,
      label: TYPE_FLERTALL[type] || TYPE_LABEL[type] || type,
      antall: alle.length,
      beste: alle[0].score,
      treff: alle,
    }))
    .sort((a, b) => b.beste - a.beste
      || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  return { termer, grupper, totalt: treff.length, forKort: false };
}

// ---------------------------------------------------------------------------
//  UTDRAGET
// ---------------------------------------------------------------------------
//  Et vindu rundt det første treffet i teksten, med søkeordene uthevet. Teksten
//  escapes FØR <mark> settes inn, så innhold aldri kan smugle inn markup.
export function utdrag(p, termer, { bredde = 150 } = {}) {
  if (!p.tekst) return "";
  // Vaktposten: skulle normaliseringen likevel ha endret lengden (et tegn
  // toLowerCase ikke er én-til-én for), viser vi begynnelsen i stedet for å
  // skjære på en forskjøvet posisjon.
  const trygtKart = p.nTekst.length === p.tekst.length;
  let i = -1;
  if (trygtKart) {
    for (const t of termer) {
      const funn = p.nTekst.indexOf(t);
      if (funn >= 0 && (i < 0 || funn < i)) i = funn;
    }
  }
  // Bare tittelen traff: vis begynnelsen av teksten som kontekst.
  const start = i < 0 ? 0 : Math.max(0, i - Math.floor(bredde / 3));
  const slutt = Math.min(p.tekst.length, start + bredde);
  const bit = p.tekst.slice(start, slutt);
  return (start > 0 ? "… " : "") + marker(bit, termer) + (slutt < p.tekst.length ? " …" : "");
}

// Markerer søkeordene i ren tekst og returnerer trygg HTML. Bitene escapes
// HVER FOR SEG etter oppdelingen, ikke før: markerte vi i den escapede
// strengen, kunne et søk på «amp» lagt en <mark> midt inne i «&amp;» og
// dermed brukket entiteten.
export function marker(tekst, termer) {
  const n = normaliser(tekst);
  if (n.length !== tekst.length) return escapeHtml(tekst);
  const spenn = [];
  for (const t of termer) {
    let i = n.indexOf(t);
    while (i >= 0) { spenn.push([i, i + t.length]); i = n.indexOf(t, i + t.length); }
  }
  if (!spenn.length) return escapeHtml(tekst);
  spenn.sort((a, b) => a[0] - b[0]);
  const flettet = [spenn[0]];
  for (const [a, b] of spenn.slice(1)) {
    const siste = flettet[flettet.length - 1];
    if (a <= siste[1]) siste[1] = Math.max(siste[1], b);
    else flettet.push([a, b]);
  }
  let ut = "", pos = 0;
  for (const [a, b] of flettet) {
    ut += escapeHtml(tekst.slice(pos, a)) + "<mark>" + escapeHtml(tekst.slice(a, b)) + "</mark>";
    pos = b;
  }
  return ut + escapeHtml(tekst.slice(pos));
}
