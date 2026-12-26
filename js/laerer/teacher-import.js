// ============================================================================
//  LÆRER — IMPORT / EKSPORT / FLETTING
// ----------------------------------------------------------------------------
//  Eksporterer hele datasettet til JSON, og importerer ved enten å erstatte
//  alt eller flette inn med konfliktløsing felt for felt.
// ============================================================================

import { state, openAdminModal, closeAdminModal } from "./teacher-state.js";
import {
  addArtistsBulk,
  deleteAllArtists,
  updateTech,
  addTech,
  saveDocsBulk,
  saveGenealogyTree,
  updateArtistFields,
  mergeVarmekartRows,
  saveReferanser,
  addPodcast,
  updatePodcast,
  lagreNotat,
  setTeacherChecks,
  savePlaner,
} from "../data/store.js";
import { normaliserPlaner } from "../visning/presentasjon-modell.js";
import { escapeHtml } from "../felles/util.js";
import { $ } from "../data/shared.js";
import { GENEALOGY_META_GENRES, isMainGenre } from "../sjangre/genre-model.js";
import { validateTree } from "../sjangre/genre-validate.js";
import { ARTIST_LABELS, ARTIST_COMPARE_FIELDS, ARTIST_EXPORT_FIELDS } from "../data/artist-schema.js";
import { INSTRUMENTS } from "../felles/limits.js";
import { rensFakta, rensSelskapsfelt, plateselskapIdForSide } from "../felles/plateselskaper.js";
import { validateArtistsForImport, normalizeImportFile, CONTENT_KEYS, decadeDoc, erDelpost } from "../data/import-format.js";
import { melding, bekreft, sporTekst } from "../ui/ui-modal.js";
import { sjekkerEndretAvImport, sjekkerUten } from "../data/sjekket-filter.js";
import { erKopiNokkel } from "../visning/visningskopi-modell.js";
import { tilKopi, finnSted } from "../quiz/quiz-modell.js";
import { quizerLastet, quizerFeil, quizTre, finnQuizPost } from "../quiz/quiz-liste.js";
import { hentAlle as hentAlleQuizer, lagre as lagreQuizer, feiltekst as quizFeiltekst } from "../quiz/quiz-lager.js";
import { quizerFraKopi } from "./quiz-hjelp.js";
import { erGjestemodus } from "../data/gjest.js";

// Notatene uten sikkerhetskopiene av visningene (se exportData).
const utenKopier = (notater) => Object.fromEntries(Object.entries(notater || {}).filter(([k]) => !erKopiNokkel(k)));

// Feltlister og etiketter kommer fra det delte artist-skjemaet.
const EXPORT_FIELDS = ARTIST_EXPORT_FIELDS;
const MERGE_LABELS = ARTIST_LABELS;
const COMPARE_FIELDS = ARTIST_COMPARE_FIELDS;

// Quizene til kopien. De leses ikke før de trengs, så kanEksportere() henter dem.
let quizerTilKopi = [];

const mergeState = { queue: [], newArtists: [], index: 0, ferdig: null };

// Sjekk faller bort når en import endrer teksten (v6.89, brukervalg
// 2026-10-13): den nye teksten er ikke lest. fjern = { kategori: Set(id) }
// fra sjekkerEndretAvImport, regnet ut FØR skrivingen. Gir antallet som ble
// fjernet. Artistene har sjekken på kortet og håndteres i finishMerge.
async function fjernSjekker(fjern) {
  const { data, antall } = sjekkerUten(state.teacherChecks || {}, fjern);
  if (!antall) return 0;
  try {
    await setTeacherChecks(data);
    return antall;
  } catch (e) {
    console.error("Fikk ikke fjernet sjekkene etter importen:", e);
    return 0;
  }
}
const sjekkMerknad = (n) => (n ? ` Sjekk er fjernet på ${n} av dem, siden teksten er endret.` : "");

// Konfliktdialogen løses av læreren LENGE etter at handleMergeFile returnerer.
// Uten dette løftet fortsatte importen med beskrivelser, teknologi, sider,
// varmekart og sjangertre mens dialogen fortsatt sto åpen — og avbrøt læreren,
// sa appen «ingen endringer er lagret» mens alt det andre alt lå i databasen.
// meldMergeFerdig(false) = avbrutt, (true) = fullført.
function ventPaMerge() {
  return new Promise((res) => { mergeState.ferdig = res; });
}
function meldMergeFerdig(fullfort) {
  const res = mergeState.ferdig;
  mergeState.ferdig = null;
  if (res) res(fullfort);
}
// true mens finishMerge faktisk lagrer — så flette-avbrudd-vakten ikke tolker
// en normal fullføring som et avbrudd.
let mergeCommitting = false;

function mergeHasUnsaved() {
  return mergeState.newArtists.length > 0 ||
    mergeState.queue.some((it) => it.conflicts.length > 0 || Object.keys(it.resolved).length > 0);
}

export function setupDataButtons() {
  $("#btn-export").addEventListener("click", handleExport);

  const importInput = $("#input-import");
  $("#btn-import").addEventListener("click", () => { importInput.value = ""; importInput.click(); });
  importInput.addEventListener("change", (e) => handleImportFile(e.target.files[0]));

  $("#btn-nuke").addEventListener("click", async () => {
    // Backupen under må være komplett FØR slettingen går mot serveren.
    if (!(await kanEksportere())) return;
    if (!(await bekreft("Dette sletter ALL artistdata permanent. Handlingen kan ikke angres.", { tittel: "Er du HELT sikker?", ja: "Gå videre", farlig: true }))) return;
    // Samme sikkerhetsnett som «Erstatt alle»: full backup lastes ned FØR
    // slettingen, og læreren må aktivt skrive SLETT for å bekrefte.
    downloadJson(buildExportData(), `musikkhistorie-BACKUP-${dateStamp()}.json`);
    const svar = await sporTekst(
      "En sikkerhetskopi skal nå ligge i Nedlastinger (musikkhistorie-BACKUP-…).\n\n" +
      "Skriv SLETT for å bekrefte at all artistdata skal slettes permanent:",
      "", { tittel: "Slette all artistdata", ok: "Slett" }
    );
    if (svar === null) return;
    if (svar.trim().toUpperCase() !== "SLETT") {
      melding("Sletting avbrutt. Du må skrive SLETT for å bekrefte.");
      return;
    }
    try {
      await deleteAllArtists();
      melding("All data er slettet.");
    } catch (err) {
      melding("Feil ved sletting: " + err.message);
    }
  });

  $("#merge-keep-all").addEventListener("click", () => bulkMerge("existing"));
  $("#merge-use-all").addEventListener("click",  () => bulkMerge("imported"));
  $("#merge-next").addEventListener("click", advanceMerge);
}

// Hvilket nivå (meta/main/sub) en sjanger hører til — samme inndeling som
// lærer-dashboardet. Delt av eksport og import. Treet er eneste kilde til
// metasjangre (config-lista er fjernet, v3.20).
function genreSectionOf(name) {
  return GENEALOGY_META_GENRES.includes(name) ? "meta" : (isMainGenre(name) ? "main" : "sub");
}

// Har tiåret noe innhold verdt å eksportere/importere? (samfunn, teknologi
// eller kilder — det er alt et tiårsdokument består av.)
function hasDecadeContent(d) {
  return !!(d && (d.society || d.tech || (Array.isArray(d.kilder) && d.kilder.length)));
}

// Bygger hele eksport-objektet fra gjeldende state. Delt av den manuelle
// «Eksporter»-knappen og av auto-sikkerhetskopien før «Erstatt alle».
// Tar med ALLE artister uansett status (også ventende forslag), alle
// eksportfelter (inkl. votedUpBy) OG lærerens sjekk-fremdrift (teacherChecks),
// så backupen bevarer alt pensuminnhold før deleteAllArtists. `pendingEdits`
// (åpne studentforslag) tas bevisst IKKE med — de er flyktige og skal
// behandles, ikke arkiveres. `formatVersion` merker filformatet.
function buildExportData() {
  const artists = state.artists
    .map((a) => Object.fromEntries(EXPORT_FIELDS.map((f) => [f, a[f] ?? null])));

  const decades = {};
  for (const [id, d] of Object.entries(state.decadeDescs)) {
    if (hasDecadeContent(d)) {
      decades[id] = decadeDoc(d);
    }
  }

  // Sjangerbeskrivelser eksporteres NESTET i tre bolker (meta → main → sub), så
  // fila blir oversiktlig i stedet for én lang flat liste. Bolken bestemmes av
  // sjangerens TYPE (samme inndeling som lærer-dashboardet):
  //   metasjanger (treets metasjangre) → meta
  //   tre-sjanger  (isMainGenre)        → main
  //   ellers (fri undersjanger)         → sub
  // Metasjangre som også er tre-noder (Blues, Jazz, Gospel …) havner under meta.
  // Hvert navn står ÉN gang (ett dokument); alle nivå-tekstene ligger i samme
  // dokument. story = sjangerhistorien (eneste kilde — ingen standardtekst i
  // koden) — må med i backupen, ellers går tekstene tapt ved «Erstatt alle».
  const genreDescriptions = { meta: {}, main: {}, sub: {} };
  Object.entries(state.genreDescs)
    .map(([id, s]) => { const { id: _omit, ...rest } = s; return [id, rest]; })
    .filter(([, rest]) => rest.main || rest.sub || rest.story || rest.meta)
    .sort(([aId], [bId]) => aId.localeCompare(bId, "no"))
    .forEach(([id, rest]) => { genreDescriptions[genreSectionOf(id)][id] = rest; });

  // Koblingsbeskrivelser (strekene i slektstreet) — doc-ID «fra__til» beholdes
  // som nøkkel, så import kan skrive rett tilbake til samme dokumenter.
  const edgeDescriptions = {};
  Object.entries(state.edgeDescs || {})
    .map(([id, s]) => { const { id: _omit, ...rest } = s; return [id, rest]; })
    // Tekst ELLER kilder (audit-funn 30): #es-save lagrer { description,
    // kilder } uten å kreve tekst, så en kobling kan ha kildeliste alene.
    // Et rent description-filter lot slike rader falle ut av eksporten, mens
    // rydde-advarselen lovet at «ta en eksport først» reddet dem.
    .filter(([, rest]) => rest.description || (rest.kilder || []).length)
    .sort(([aId], [bId]) => aId.localeCompare(bId, "no"))
    .forEach(([id, rest]) => { edgeDescriptions[id] = rest; });

  const tech = state.techItems.map(t => {
    const { id, ...rest } = t;
    return rest;
  });

  // Innholdssidene (Om historie, Røtter) og varmekartet — fra content-
  // samlingen, så backupen inneholder ALT pensuminnhold (koden har ingen
  // fallback-tekster). Podkast-metadata tas også med. (Config er borte, v3.68:
  // instrument-vokabularet bor i koden — INSTRUMENTS i limits.js.)
  const pages = {};
  for (const [id, docData] of Object.entries(state.content || {})) {
    // Samme predikat som pageFor: en side med kilder men uten tekst er ekte
    // innhold og skal med i sikkerhetskopien.
    // Et plateselskap med navn (v7.12) er innhold også før teksten er skrevet:
    // uten det ville et nytt selskap falt ut av sikkerhetskopien.
    const harInnhold = docData && (docData.body || (Array.isArray(docData.kilder) && docData.kilder.length)
      || (plateselskapIdForSide(id) && docData.navn));
    if (id !== "varmekart" && harInnhold) pages[id] = docData;
  }
  const varmekart = state.content?.varmekart?.heat
    ? { heat: state.content.varmekart.heat, updatedAt: state.content.varmekart.updatedAt || null }
    : null;

  // Frittstående referanser (content/referanser): egen toppnøkkel, ikke en
  // «side» — dokumentet har ingen body, og ville falt ut av pages-filteret.
  const referanser = Array.isArray(state.content?.referanser?.kilder) && state.content.referanser.kilder.length
    ? { kilder: state.content.referanser.kilder, updatedAt: state.content.referanser.updatedAt || null }
    : null;

  const podcasts = state.podcasts.map((p) => {
    const { id, ...rest } = p;
    return rest;
  });

  const out = {
    formatVersion: 1,
    artists, decades, genreDescriptions, edgeDescriptions, tech, pages, podcasts,
    teacherChecks: state.teacherChecks || null,
  };
  if (varmekart) out.varmekart = varmekart;
  if (referanser) out.referanser = referanser;
  // Kjøreplanene (content/presentasjoner, v5.25): egen toppnøkkel, som
  // referansene. Dokumentet har verken body eller kilder og falt ut av
  // pages-filteret, så planene var aldri med i en sikkerhetskopi, heller ikke
  // i den før «Slett alt» (audit v5.42 funn 5). Samleøktenes merker (samle)
  // er øktenes egen bokføring og tas ikke med.
  const planer = eksportPlaner(state.content?.presentasjoner?.planer);
  if (Object.keys(planer).length) {
    out.presentasjoner = { planer, updatedAt: state.content.presentasjoner.updatedAt || null };
  }
  // Sjangertreet (content/genealogy). Uten det er en backup ikke lenger
  // komplett: fra v4.49 er treets STRUKTUR data, ikke kode, og en gjenoppretting
  // uten det ville gitt en app helt uten sjangervokabular.
  if (state.content?.genealogy?.nodes?.length) out.genealogy = state.content.genealogy;
  // Lærerens private notater til kortene (v6.50, egen samling bare læreren
  // leser). Uten dem ville en gjenoppretting mistet alt som er skrevet til
  // timene.
  // Sikkerhetskopiene av visningene (visning:<økt>, v7.15) er ikke med: en
  // gammel eksport importert senere ville ellers spurt om visninger som alt er
  // lagret eller forkastet (kontrollrunden 2026-10-29).
  const notater = utenKopier(state.notater);
  if (Object.keys(notater).length) out.notater = notater;
  // Quizene (v7.65), i filformatet deres, med avhukingen og sjangeren.
  if (quizerTilKopi.length) out.quizer = quizerTilKopi.map(tilKopi);
  return out;
}

// Planene slik de eksporteres og sammenlignes: tittel, laget og stopp.
function eksportPlaner(raa) {
  return Object.fromEntries(Object.entries(normaliserPlaner(raa))
    .map(([id, p]) => [id, { tittel: p.tittel, laget: p.laget, stopp: p.stopp }]));
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

// Laster ned et objekt som en JSON-fil i lærerens nettleser.
function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url  = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href     = url;
  link.download = filename;
  link.click();
  // Revoker sent — å revokere synkront rett etter click() kan avbryte selve
  // nedlastingen i enkelte nettlesere.
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Vakten foran ALLE eksporter, også de automatiske sikkerhetskopiene før
// «Slett alt» og «Erstatt alle» (v5.35, audit-funn 26). buildExportData leser
// åtte samlinger rett fra state, og en amputert backup er verre enn ingen,
// fordi den ser komplett ut. Vakten dekket bare artister og content: landet de
// først, eller feilet en av de andre lytterne, ble fila stille ufullstendig.
//
// I tillegg: på en maskin uten nett hever SDK-en et TOMT snapshot fra cachen,
// og lastet-flaggene settes på første snapshot uansett innhold. Det kan ikke
// skilles fra ekte data uten metadata-lyttere (includeMetadataChanges ville
// gitt ekstra omtegninger på alle flater), så en nesten tom eksport må
// bekreftes av læreren i stedet.
// Async fra v6.25: bekreftelsen er appens egen dialog, så svaret kommer
// etterpå. Kallstedene venter (await).
async function kanEksportere() {
  const mangler = [
    ["artistene", state.artistsLoaded],
    ["innholdet", state.contentLoaded],
    ["sjangerbeskrivelsene", state.genreDescsLoaded],
    ["koblingsbeskrivelsene", state.edgeDescsLoaded],
    ["innovasjonskortene", state.techLoaded],
    ["tiårene", state.decadesLoaded],
    ["podkastene", state.podcastsLoaded],
    ["avkryssingene", state.teacherChecksLoaded],
    // En gjest får ikke lese dem, og er reglene ikke publisert, finnes det ingen.
    ["quizene", quizerLastet() || !!quizerFeil() || erGjestemodus()],
  ].filter(([, lastet]) => !lastet).map(([navn]) => navn);
  if (mangler.length) {
    melding(`Dataene er ikke ferdig lastet (${mangler.join(", ")}). Vent noen sekunder og prøv igjen, ellers blir sikkerhetskopien ufullstendig. Står det en feilmelding øverst på siden, må siden lastes på nytt først.`);
    return false;
  }
  quizerTilKopi = [];
  if (quizerLastet()) {
    try { quizerTilKopi = await hentAlleQuizer(); } catch (err) {
      if (!(await bekreft(quizFeiltekst(err), { tittel: "Quizene ble ikke lest", ja: "Fortsett uten quizene" }))) return false;
    }
  }
  if (!state.artists.length || !state.content?.genealogy?.nodes?.length) {
    return bekreft("Den har ingen artister eller intet sjangertre. Det skjer typisk når nettleseren er uten nett og bare har en tom lokal kopi. Vil du fortsette likevel?", { tittel: "Sikkerhetskopien ser nesten tom ut", ja: "Fortsett likevel" });
  }
  return true;
}

async function handleExport() {
  if (!(await kanEksportere())) return;
  downloadJson(buildExportData(), `musikkhistorie-${dateStamp()}.json`);
}

let pendingImportData = null;

// Bygger en lesbar norsk feilrapport fra validateArtistsForImport, med
// radnummer, så læreren kan rette filen. Understreker at ingenting er endret.
function formatImportErrors(errors) {
  const shown = errors.slice(0, 12).map((e) =>
    `• Rad ${e.row}${e.name ? ` («${e.name}»)` : ""}: ${e.problems.join(" ")}`
  );
  const more = errors.length > 12 ? `\n… og ${errors.length - 12} rad(er) til.` : "";
  return `Importen ble avbrutt. ${errors.length} rad(er) har feil, og INGENTING er endret:\n\n` +
         `${shown.join("\n")}${more}\n\nRett opp filen og prøv igjen.`;
}


// Alle toppnøkler appen forstår. Ukjente nøkler (feilstavet, eller fra et nyere
// format) ignoreres stille ved import — vi advarer i stedet, så delvise/skjeve
// pakker oppdages.
const KNOWN_IMPORT_KEYS = new Set(["formatVersion", "artists", "teacherChecks", "notater", "quizer", ...CONTENT_KEYS]);

// Sjangre (mainGenre) i importen som ikke finnes i slektstreet — samme
// «single source of truth»-sjekk som redigeringsskjemaet. Advarsel, ikke feil.
function collectUnknownGenres(artists) {
  const bad = new Set();
  for (const a of artists || []) {
    const mg = Array.isArray(a.mainGenre) ? a.mainGenre : (a.mainGenre ? [a.mainGenre] : []);
    for (const g of mg) {
      const name = String(g || "").trim();
      if (name && !isMainGenre(name)) bad.add(name);
    }
  }
  return [...bad];
}

// Instrument-verdier i importen utenfor INSTRUMENTS-vokabularet (limits.js) —
// samme vakt som sjangrene, saa Saxofon/Saksofon-drift ikke kan gjenoppstaa
// via en gammel backup. Advarsel, ikke feil.
function collectUnknownInstruments(artists) {
  const bad = new Set();
  for (const a of artists || []) {
    for (const v of [a.instrument, a.instrument2]) {
      const name = String(v || "").trim();
      if (name && !INSTRUMENTS.includes(name)) bad.add(name);
    }
  }
  return [...bad];
}

function importParts(data) {
  const parts = [];
  const artistCount = (data.artists || []).filter(a => a.name).length;
  if (artistCount) parts.push(`${artistCount} artister`);
  const decadeCount = Object.keys(data.decades || {}).length;
  if (decadeCount) parts.push(`${decadeCount} tiårsbeskrivelser`);
  const subCount = Object.keys(data.genreDescriptions || {}).length;
  if (subCount) parts.push(`${subCount} sjangerbeskrivelser`);
  const edgeCount = Object.keys(data.edgeDescriptions || {}).length;
  if (edgeCount) parts.push(`${edgeCount} koblingsbeskrivelser`);
  if ((data.tech || []).length) parts.push(`${data.tech.length} teknologier`);
  const pageCount = Object.keys(data.pages || {}).length;
  if (pageCount) parts.push(`${pageCount} innholdsside(r)`);
  if (data.varmekart?.heat) parts.push(`varmekart (${Object.keys(data.varmekart.heat).length} sjangre)`);
  if (Array.isArray(data.referanser?.kilder) && data.referanser.kilder.length) parts.push(`${data.referanser.kilder.length} frittstående referanser`);
  const planAntall = Object.keys(normaliserPlaner(data.presentasjoner?.planer)).length;
  if (planAntall) parts.push(`${planAntall} kjøreplan(er) (legges til eller erstatter planen med samme id, du får se lista først)`);
  if ((data.podcasts || []).length) parts.push(`${data.podcasts.length} podkastepisoder`);
  const notatAntall = Object.keys(utenKopier(data.notater)).length;
  if (notatAntall) parts.push(`${notatAntall} private notater (erstatter notatet til samme kort)`);
  const quizAntall = quizerFraKopi(data.quizer).length;
  if (quizAntall) parts.push(`${quizAntall} ${quizAntall === 1 ? "quiz" : "quizer"} (erstatter den samme quizen hvis du har den)`);
  if (Array.isArray(data.genealogy?.nodes) && data.genealogy.nodes.length) {
    parts.push(`sjangertreet (${data.genealogy.nodes.length} sjangre)`);
  }
  // Sjekk-fremdriften ble skrevet uten å stå i «Filen inneholder …».
  if (data.teacherChecks && typeof data.teacherChecks === "object") {
    parts.push("sjekk-fremdrift (slås sammen med din, ingenting fjernes)");
  }
  return parts;
}

async function handleImportFile(file) {
  if (!file) return;
  let raw;
  try { raw = JSON.parse(await file.text()); } catch { melding("Ugyldig JSON-fil."); return; }

  const data = normalizeImportFile(raw);
  if (!data) {
    melding("Ugyldig format. Filen må være en artist-liste eller et objekt med innhold (artists, pages, varmekart …)."); return;
  }

  // Valider HELE artistlista før noe kan skrives/slettes. Slår feil her ⇒
  // ingenting røres, og «Erstatt alle» kan ikke slette dagens data og så
  // feile på en skjev fil.
  const { ok, errors } = validateArtistsForImport(data.artists);
  if (!ok) { melding(formatImportErrors(errors)); return; }

  // Ikke-blokkerende advarsler: ukjente toppnøkler (feilstavet/nyere format som
  // ellers droppes stille) og sjangre som ikke finnes i slektstreet.
  const warnings = [];
  const unknownKeys = Array.isArray(raw) ? [] : Object.keys(raw).filter((k) => !KNOWN_IMPORT_KEYS.has(k));
  if (unknownKeys.length) warnings.push(`Ukjente felter i fila (blir IKKE importert): ${unknownKeys.join(", ")}.`);
  const unknownGenres = collectUnknownGenres(data.artists);
  if (unknownGenres.length) warnings.push(`Sjangre som ikke finnes i slektstreet (vises ikke i tre-visningene): ${unknownGenres.slice(0, 15).join(", ")}${unknownGenres.length > 15 ? " …" : ""}.`);
  const unknownInstruments = collectUnknownInstruments(data.artists);
  if (unknownInstruments.length) warnings.push(`Instrumenter utenfor vokabularet (splitter filteret/statistikken): ${unknownInstruments.slice(0, 15).join(", ")}${unknownInstruments.length > 15 ? " …" : ""}.`);
  if (warnings.length && !(await bekreft(warnings.join("\n\n") + "\n\nSjekk for skrivefeil. Importere likevel?", { tittel: "Advarsler i fila", ja: "Importer likevel" }))) return;

  const parts = importParts(data);
  if (!parts.length) { melding("Fila inneholder ikke noe å importere."); return; }

  // Ren innholdsfil (ingen artister): erstatt/flett-valget gjelder bare
  // artistlista — importer innholdet direkte etter én bekreftelse.
  if (!data.artists.length) {
    if (!(await bekreft("Eksisterende innhold med samme navn overskrives.", { tittel: `Importere ${parts.join(", ")}?`, ja: "Importer" }))) return;
    await importDescriptions(data);
    await importTechItems(data.tech);
    await importExtras(data);
    return;
  }

  pendingImportData = data;
  $("#import-choice-desc").textContent = `Filen inneholder ${parts.join(", ")}.`;
  openAdminModal("modal-import-choice");
}

export function setupImportChoice() {
  $("#import-replace").addEventListener("click", async () => {
    closeAdminModal("modal-import-choice");
    if (pendingImportData) {
      // Bare importer beskrivelser/teknologi/innhold hvis selve erstatningen
      // faktisk ble gjennomført (læreren kan ha avbrutt bekreftelsen).
      const didReplace = await handleReplace(pendingImportData.artists);
      if (didReplace) {
        await importDescriptions(pendingImportData);
        await importTechItems(pendingImportData.tech);
        await importExtras(pendingImportData);
      }
    }
    pendingImportData = null;
  });
  $("#import-merge").addEventListener("click", async () => {
    closeAdminModal("modal-import-choice");
    if (pendingImportData) {
      // Avbryter læreren konfliktdialogen, skal HELE importen avbrytes — ikke
      // bare artistdelen. Alt annet innhold ble tidligere skrevet uansett.
      const fullfort = await handleMergeFile(pendingImportData.artists);
      if (fullfort) {
        await importDescriptions(pendingImportData);
        await importTechItems(pendingImportData.tech);
        await importExtras(pendingImportData);
      }
    }
    pendingImportData = null;
  });

  // Flette-modalen lukkes med backdrop-klikk/Escape (generisk). Lukkes den midt
  // i konfliktløsingen, gikk nye artister + autofyll tidligere tapt uten spor;
  // her oppdager vi det og varsler tydelig i stedet.
  const mergeModal = document.getElementById("modal-merge");
  if (mergeModal && "MutationObserver" in window) {
    new MutationObserver(() => {
      if (mergeModal.classList.contains("open")) return;
      // finishMerge lukker dialogen SELV før den skriver, og melder fra i sin
      // egen finally. Blander vi oss her, ville resten av importen startet
      // midt i artistskrivingen.
      if (mergeCommitting) return;
      if (mergeHasUnsaved()) {
        mergeState.queue = []; mergeState.newArtists = []; mergeState.index = 0;
        melding("Flettingen ble avbrutt. Ingenting er lagret, heller ikke beskrivelser, teknologikort eller annet innhold i fila. Importer fila på nytt for å prøve igjen.");
      }
      meldMergeFerdig(false);
    }).observe(mergeModal, { attributes: true, attributeFilter: ["class"] });
  }
}

async function importDescriptions({ decades, genreDescriptions, edgeDescriptions }) {
  // decadeDoc plukker feltene ETT FOR ETT (samme hjelper som eksporten bruker):
  // en rå skriving av objektet fra fila ville dratt inn igjen felter appen ikke
  // har lenger, fra en eldre sikkerhetskopi.
  //
  // partial: skrivingen går med merge, og et felt fila ikke nevner skal stå
  // urørt. Uten dette nullstilte en fil med bare { society } både tiårets
  // teknologitekst og kildene dets.
  const decadeEntries = Object.entries(decades || {})
    .filter(([, data]) => hasDecadeContent(data))
    .map(([id, data]) => ({ id, data: decadeDoc(data, { partial: true }) }))
    .filter(({ data }) => Object.keys(data).length);

  // Appen leser KUN nivåfeltene (main/sub) og story. Alt annet i et
  // sjangerdokument ignoreres — og en fil uten dem har ingenting å skrive.
  const genreEntries = [];
  for (const [id, data] of Object.entries(genreDescriptions || {})) {
    if (data && (data.main || data.sub || data.story || data.meta)) genreEntries.push({ id, data });
  }

  // Koblingsbeskrivelser: nøkkelen ER dokument-ID-en («fra__til»); kun
  // oppføringer med innhold skrives (tomme ville bare skapt spøkelses-
  // dokumenter). Tekst ELLER kilder, samme predikat som eksporten
  // (audit-funn 30) — ellers kunne ikke en kilder-bare rad gjenopprettes fra
  // backupen den nettopp ble reddet til.
  const edgeEntries = Object.entries(edgeDescriptions || {})
    .filter(([, data]) => data && (data.description || (data.kilder || []).length))
    .map(([id, data]) => ({ id, data }));

  const fjern = sjekkerEndretAvImport({ decades, genreDescriptions, edgeDescriptions }, state);

  // Batchet skriving (saveDocsBulk) i stedet for dokument-for-dokument.
  // En batch er alt-eller-ingenting, så feiltelling skjer per samling.
  let ok = 0, fail = 0;
  try { ok += await saveDocsBulk("decades", decadeEntries); }
  catch (e) { fail += decadeEntries.length; console.error("Tiår-import feilet:", e); }
  try { ok += await saveDocsBulk("genreDescriptions", genreEntries); }
  catch (e) { fail += genreEntries.length; console.error("Sjanger-import feilet:", e); }
  try { ok += await saveDocsBulk("edgeDescriptions", edgeEntries); }
  catch (e) { fail += edgeEntries.length; console.error("Koblings-import feilet:", e); }

  if (fail > 0) {
    melding(`${fail} beskrivelse(r) kunne ikke lagres.\n\nSannsynlig årsak: Firestore-reglene tillater ikke skriving til 'genreDescriptions', 'edgeDescriptions' eller 'decades'.\n\nGå til Firebase Console → Firestore → Rules og publiser oppdaterte regler.`);
  } else if (ok > 0) {
    melding(`${ok} beskrivelse(r) importert.${sjekkMerknad(await fjernSjekker(fjern))}`);
  }
}

// Innholdssider, varmekart og podkaster fra importfila. Podkaster
// oppdateres på tittel-match (så en re-import ikke dupliserer episoder);
// (Config i gamle backuper ignoreres — vokabularet bor i koden, v3.68.)
// Union av to sjekk-kart: { kategori: [id, ...] }. Verdier som ikke er lister
// hoppes over framfor å velte importen. Ren funksjon, testet.
export function flettSjekker(gjeldende, fraFil) {
  const ut = { ...(gjeldende || {}) };
  for (const [kategori, liste] of Object.entries(fraFil || {})) {
    if (!Array.isArray(liste)) continue;
    const fra = Array.isArray(ut[kategori]) ? ut[kategori] : [];
    ut[kategori] = [...new Set([...fra, ...liste])];
  }
  return ut;
}

async function importExtras({ pages, varmekart, referanser, podcasts, teacherChecks, genealogy, presentasjoner, notater, quizer }) {
  const done = [];
  const failed = [];

  const pageEntries = Object.entries(pages || {})
    .filter(([id, d]) => id !== "varmekart" && d
      && ((typeof d.body === "string" && d.body.trim())
        || (Array.isArray(d.kilder) && d.kilder.length)
        || (plateselskapIdForSide(id) && typeof d.navn === "string" && d.navn.trim())))
    // kilder tas MED (instrumentsammendragene har dem): uten dette ville en
    // eksport→import stille tømt kildelistene, siden saveDocsBulk skriver hele
    // dokumentet og ikke fletter. Sider uten kilder får ikke feltet påført.
    .map(([id, d]) => {
      const data = { updatedAt: d.updatedAt || new Date().toISOString() };
      if (typeof d.body === "string" && d.body.trim()) data.body = d.body;
      if (Array.isArray(d.kilder) && d.kilder.length) data.kilder = d.kilder;
      // Plateselskapenes faktafelt (v6.37): bare de kjente feltene, og bare
      // når noen av dem har innhold. Gjelder også sikkerhetskopiene, som har
      // feltet med fordi eksporten tar hele dokumentet.
      const fakta = rensFakta(d.fakta);
      if (fakta) data.fakta = fakta;
      // Plateselskapets navn og skrivemåter (v7.12). Importen skriver hele
      // dokumentet, så en fil uten dem (en eldre tekstfil) beholder dem som
      // står i appen. Ellers ville selskapet forsvunnet fra lista.
      if (plateselskapIdForSide(id)) {
        Object.assign(data, rensSelskapsfelt(d.navn ? d : state.content?.[id] || {}));
      }
      return { id, data };
    });
  if (pageEntries.length) {
    const fjern = sjekkerEndretAvImport({ pages: Object.fromEntries(pageEntries.map((e) => [e.id, e.data])) }, state);
    try {
      await saveDocsBulk("content", pageEntries);
      const n = await fjernSjekker(fjern);
      done.push(`${pageEntries.length} innholdsside(r)${n ? ` (sjekk fjernet på ${n}, siden teksten er endret)` : ""}`);
    }
    catch (e) { console.error("Side-import feilet:", e); failed.push("innholdssidene"); }
  }

  // Varmekartet FLETTES rad for rad (mergeVarmekartRows): sjangre fila ikke
  // nevner, beholder tallene sine. En delvis fil (f.eks. bare den nye sjangeren)
  // er derfor trygg — den skrev tidligere over hele kartet og slettet resten.
  if (varmekart && varmekart.heat && typeof varmekart.heat === "object") {
    try {
      const { written, kept, skipped } = await mergeVarmekartRows(varmekart.heat);
      done.push(`varmekartet (${written.length} sjanger-rad(er) oppdatert, ${kept.length} beholdt)`);
      if (skipped.length) console.warn("Varmekart-import: hoppet over rader som ikke er lister:", skipped);
    }
    catch (e) { console.error("Varmekart-import feilet:", e); failed.push("varmekartet"); }
  }

  // Sjangertreet ERSTATTES i sin helhet, men bare når det VALIDERER. En fil med
  // en manglende forelder eller en sykel ville ellers blitt skrevet og tatt ned
  // kartet for hele klassen — og treet er det ene dokumentet resten av
  // vokabularet henger i.
  if (genealogy && Array.isArray(genealogy.nodes)) {
    const problemer = validateTree(genealogy);
    const feil = problemer.filter((x) => x.nivå === "feil");
    if (feil.length) {
      console.error("Sjangertre-import avvist:", feil);
      melding("Sjangertreet i fila ble AVVIST og er ikke importert:\n\n· "
        + feil.slice(0, 8).map((f) => f.melding).join("\n· ")
        + (feil.length > 8 ? `\n· … og ${feil.length - 8} til` : ""));
      failed.push("sjangertreet");
    } else {
      try {
        // saveGenealogyTree skriver UTEN merge, slik kommentaren over lover:
        // Firestore dyp-fletter map-felter ved merge, så en fjernet/omdøpt
        // familie i families-mapen ville blitt liggende igjen usett.
        await saveGenealogyTree(genealogy);
        done.push(`sjangertreet (${genealogy.nodes.length} noder)`);
        problemer.filter((x) => x.nivå === "advarsel")
          .forEach((a) => console.warn("Sjangertre-advarsel:", a.melding));
      } catch (e) { console.error("Sjangertre-import feilet:", e); failed.push("sjangertreet"); }
    }
  }

  // Frittstående referanser ERSTATTES i sin helhet: lista er ett dokument, og
  // en delvis fil skal ikke etterlate en halv liste.
  if (Array.isArray(referanser?.kilder)) {
    try {
      await saveReferanser(referanser.kilder);
      done.push(`${referanser.kilder.length} frittstående referanse(r)`);
    } catch (e) { console.error("Referanse-import feilet:", e); failed.push("de frittstående referansene"); }
  }

  // Kjøreplanene FLETTES plan for plan (merge på planer.<id>, i én skriving):
  // planer som ikke står i fila, blir liggende. Læreren ser først hvilke
  // som legges til og hvilke som erstattes, så en plan hun har slettet etter
  // eksporten, ikke kommer tilbake uten at hun vet det.
  if (presentasjoner && typeof presentasjoner.planer === "object") {
    const fraFil = eksportPlaner(presentasjoner.planer);
    const naa = eksportPlaner(state.content?.presentasjoner?.planer);
    const nye = Object.entries(fraFil).filter(([id]) => !naa[id]);
    const erstattes = Object.entries(fraFil)
      .filter(([id, p]) => naa[id] && JSON.stringify(naa[id]) !== JSON.stringify(p));
    if (nye.length || erstattes.length) {
      const linjer = [
        ...nye.map(([, p]) => `Ny: «${p.tittel}» (${p.stopp.length} stopp)`),
        ...erstattes.map(([, p]) => `Erstatter: «${p.tittel}» (${p.stopp.length} stopp)`),
      ];
      const vis = linjer.slice(0, 15).join("\n") + (linjer.length > 15 ? `\n… og ${linjer.length - 15} til` : "");
      if (await bekreft(`${vis}\n\nPlaner som ikke står i fila, blir liggende. Importere disse kjøreplanene?`, { tittel: "Kjøreplaner i fila", ja: "Importer" })) {
        try {
          // Én skriving for alle (kontrollrunden for v5.45): hver skriving i
          // content-samlingen koster én lesing per tilkoblet klient.
          await savePlaner(Object.fromEntries([...nye, ...erstattes]));
          done.push(`${nye.length + erstattes.length} kjøreplan(er)`);
        } catch (e) { console.error("Kjøreplan-import feilet:", e); failed.push("kjøreplanene"); }
      } else {
        done.push("kjøreplanene hoppet over");
      }
    }
  }

  if (Array.isArray(podcasts) && podcasts.length) {
    try {
      const byTitle = new Map(state.podcasts.map((p) => [String(p.title || "").trim().toLowerCase(), p]));
      let n = 0;
      for (const ep of podcasts) {
        const title = String(ep?.title || "").trim();
        if (!title) continue;
        const { id: _omit, ...epData } = ep;
        const existing = byTitle.get(title.toLowerCase());
        if (existing) await updatePodcast(existing.id, epData);
        else await addPodcast(epData);
        n++;
      }
      if (n) done.push(`${n} podkastepisode(r)`);
    } catch (e) { console.error("Podkast-import feilet:", e); failed.push("podkastene"); }
  }

  // Private notater (v6.50): ett dokument per kort. Nøklene er notatNokkel
  // (aldri skråstrek, som Firestore ville lest som en understi).
  if (notater && typeof notater === "object") {
    try {
      let n = 0;
      for (const [nokkel, v] of Object.entries(notater)) {
        if (!nokkel || nokkel.includes("/") || erKopiNokkel(nokkel) || typeof v?.tekst !== "string" || !v.tekst.trim()) continue;
        await lagreNotat(nokkel, v.tekst);
        n++;
      }
      if (n) done.push(`${n} private notater`);
    } catch (e) { console.error("Notat-import feilet:", e); failed.push("de private notatene"); }
  }

  // Quizene (v7.65). En quiz med samme id erstattes, og stedet settes av treet.
  const quizene = quizerFraKopi(quizer);
  if (quizene.length) {
    try {
      const tre = quizTre();
      await lagreQuizer(quizene.map((q) => ({ ...q, sted: finnSted(q, tre) || q.sted, apen: finnQuizPost(q.id)?.apen === true })));
      done.push(`${quizene.length} ${quizene.length === 1 ? "quiz" : "quizer"}`);
    } catch (e) { console.error("Quiz-import feilet:", e); failed.push("quizene"); }
  }

  // Lærerens sjekk-fremdrift (merges inn). NB: tech-sjekker refererer doc-ID-er
  // som ikke er stabile på tvers av prosjekter — trygt ved restore til SAMME
  // prosjekt, kan peke feil ved import til et annet.
  if (teacherChecks && typeof teacherChecks === "object") {
    // UNION, ikke erstatning (brukervalg 2026-09-04). setTeacherChecks er
    // setDoc med merge, men Firestore dyp-fletter kun MAP-felter — arrays
    // erstattes. Hver kategoriliste ble derfor byttet ut med filas, så en eldre
    // backup kunne stille fjerne avhukinger læreren hadde gjort etterpå.
    // Fremdriften kan nå bare gå oppover.
    try {
      await setTeacherChecks(flettSjekker(state.teacherChecks, teacherChecks));
      done.push("sjekk-fremdrift (slått sammen)");
    }
    catch (e) { console.error("teacherChecks-import feilet:", e); failed.push("sjekk-fremdriften"); }
  }

  if (failed.length) {
    melding(`Kunne ikke importere ${failed.join(", ")}.\n\nSannsynlig årsak: Firestore-reglene er ikke publisert for 'content'-samlingen.\n\nGå til Firebase Console → Firestore → Rules og publiser oppdaterte regler.`);
  } else if (done.length) {
    melding(`Importert: ${done.join(", ")}.`);
  }
}

// Tech kan ikke bulk-skrives generisk: hvert kort må slås opp i state.techItems
// for å avgjøre add-vs-update. Skrivingene går derfor parallelt med
// Promise.allSettled, som beholder feilrapportering per dokument.
async function importTechItems(techArray) {
  if (!techArray || !techArray.length) return;
  const fjern = sjekkerEndretAvImport({ tech: techArray.filter((item) => item.name) }, state);
  const jobs = techArray
    .filter((item) => item.name)
    .map((item) => {
      const existing = state.techItems.find(t => t.name === item.name);
      return {
        name: item.name,
        kind: existing ? "updated" : "added",
        promise: existing ? updateTech(existing.id, item) : addTech(item),
      };
    });
  const results = await Promise.allSettled(jobs.map((j) => j.promise));
  let added = 0, updated = 0, fail = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      jobs[i].kind === "added" ? added++ : updated++;
    } else {
      fail++;
      console.error("Tech-import feilet for", jobs[i].name, r.reason);
    }
  });
  if (fail) melding(`${fail} teknologikort kunne ikke lagres (se konsollen).`);
  if (added || updated) {
    const n = updated ? await fjernSjekker(fjern) : 0;
    melding(`Teknologi: ${added} nye, ${updated} oppdaterte.${n ? ` Sjekk er fjernet på ${n}, siden teksten er endret.` : ""}`);
  }
}

// Erstatter hele artistsamlingen. Lista er allerede validert i
// handleImportFile, så «slett-så-feil»-scenarioet er umulig her. I tillegg
// lastes en full sikkerhetskopi av dagens data ned FØR slettingen, som et
// ekstra sikkerhetsnett dersom skrivingen skulle feile midtveis.
// Returnerer true hvis erstatningen ble gjennomført, false hvis avbrutt/feilet.
async function handleReplace(data) {
  // Vent på snapshotene: uten dem bygges backupen fra en tom (eller halv)
  // state mens deleteAllArtists sletter det som faktisk ligger på serveren.
  if (!(await kanEksportere())) return false;
  const toAdd = data
    .filter((a) => a.name)
    .map((a) => ({ proposedBy: "Eirik Sørbø", status: "active", ...a }));
  // Ikke la en tom eller feil fil tømme hele basen ved et uhell.
  if (!toAdd.length) {
    melding("Filen inneholder ingen gyldige artister. «Erstatt alle» er avbrutt for å unngå å tømme databasen.");
    return false;
  }
  // En delfil (bare noen felt per artist, f.eks. oppsummeringspunkter) ville
  // erstattet hele basen med nesten tomme kort (v5.51).
  const delposter = toAdd.filter(erDelpost);
  if (delposter.length) {
    melding(`${delposter.length} av ${toAdd.length} artister i fila mangler både metasjanger og beskrivelse, ` +
      "så fila er en delfil (bare noen felt per artist).\n\n«Erstatt alle» er avbrutt: det ville slettet resten " +
      "av feltene på alle artistene. Bruk «Flett» for å legge feltene inn i artistene som finnes.");
    return false;
  }
  if (!(await bekreft(
    `Dette sletter alle ${state.artists.length} eksisterende artister ` +
    `(inkludert stemmer og ventende forslag) og erstatter dem med ${toAdd.length} fra filen.\n\n` +
    `Åpne endringsforslag på artister overlever ikke. De får nye ID-er.\n` +
    `En full sikkerhetskopi av dagens data lastes ned først.\n\nFortsette?`,
    { tittel: "Erstatte alle artister?", ja: "Fortsett", farlig: true }
  ))) return false;
  // Last ned backupen og KREV at læreren bekrefter at fila faktisk kom før vi
  // sletter — en programmatisk nedlasting kan bli blokkert stille, og da skal
  // vi ikke slette noe.
  downloadJson(buildExportData(), `musikkhistorie-BACKUP-${dateStamp()}.json`);
  if (!(await bekreft(
    "En sikkerhetskopi skal nå ligge i Nedlastinger (musikkhistorie-BACKUP-…).\n\n" +
    "Bekreft at du finner filen der FØR vi sletter. Trykk Avbryt hvis den mangler.",
    { tittel: "Finner du sikkerhetskopien?", ja: "Ja, slett og importer", farlig: true }
  ))) return false;
  try {
    const deleted = await deleteAllArtists();
    const added = await addArtistsBulk(toAdd);
    melding(`${deleted} slettet, ${added} importert.`);
    return true;
  } catch (err) {
    console.error("Import feilet:", err);
    melding("Import feilet: " + err.message +
      "\n\nBruk sikkerhetskopien fra Nedlastinger for å gjenopprette (Importer → Erstatt alle).");
    return false;
  }
}

async function handleMergeFile(data) {
  mergeState.queue      = [];
  mergeState.newArtists = [];
  mergeState.index      = 0;
  const uteliggere = [];

  for (const imp of data) {
    if (!imp.name) continue;
    // Match mot ALLE statuser, også «pending»: eksporten tar med ventende
    // forslag, så en match kun mot active/removed ville lagt dem inn på nytt som
    // duplikater ved re-import av egen backup.
    const existing = state.artists.find(
      (a) => a.name.trim().toLowerCase() === imp.name.trim().toLowerCase()
    );
    if (!existing) {
      // En delpost uten treff blir IKKE en ny artist (v5.51): navnet er
      // trolig stavet ulikt, og kortet ville bare hatt feltene fra fila. Fra
      // v7.03 (audit v5.93 funn 24) kreves også metasjanger: en rettefil med
      // beskrivelse, men feilstavet navn, ga ellers et nytt AKTIVT kort uten
      // metasjanger, sjanger, kjønn og instrument, synlig for studentene.
      if (erDelpost(imp) || !String(imp.metaGenre ?? "").trim()) uteliggere.push(imp.name);
      else mergeState.newArtists.push(imp);
      continue;
    }

    const autoFill = {};
    const conflicts = [];
    for (const f of COMPARE_FIELDS) {
      const ev = existing[f] ?? null;
      const iv = imp[f] ?? null;
      if (JSON.stringify(ev) === JSON.stringify(iv)) continue;
      const existingEmpty = ev === null || ev === "" || (Array.isArray(ev) && !ev.length);
      const importedEmpty = iv === null || iv === "" || (Array.isArray(iv) && !iv.length);
      if (existingEmpty && !importedEmpty) {
        autoFill[f] = iv;
      } else if (!importedEmpty) {
        conflicts.push({ field: f, existing: ev, imported: iv });
      }
    }
    if (Object.keys(autoFill).length || conflicts.length) {
      mergeState.queue.push({ existing, imported: imp, conflicts, resolved: { ...autoFill } });
    }
  }

  if (uteliggere.length) {
    melding(`${uteliggere.length} navn i fila finnes ikke blant artistene og har for lite innhold til å bli nye artister (en ny artist må ha metasjanger). ` +
      `De hoppes over:\n\n${uteliggere.slice(0, 20).join(", ")}${uteliggere.length > 20 ? " …" : ""}` +
      "\n\nSjekk stavemåten i fila. Resten importeres som vanlig.");
  }

  const hasConflicts = mergeState.queue.some(item => item.conflicts.length > 0);

  // Ingenting å flette på artistene betyr IKKE at fila er tom — resten av
  // innholdet skal fortsatt importeres, så dette teller som fullført.
  if (!mergeState.queue.length && !mergeState.newArtists.length) {
    melding("Ingen endringer å flette inn."); return true;
  }
  if (!hasConflicts) { await finishMerge(); return true; }

  mergeState.index = mergeState.queue.findIndex(item => item.conflicts.length > 0);
  const ferdig = ventPaMerge();
  openAdminModal("modal-merge");
  renderMergeConflict();
  return ferdig;
}

function renderMergeConflict() {
  const { queue, index } = mergeState;
  const item = queue[index];

  const conflictItems = queue.filter(i => i.conflicts.length > 0);
  const conflictIdx = conflictItems.indexOf(item) + 1;
  $("#merge-title").textContent    = item.existing.name;
  $("#merge-progress").textContent = `Konflikt ${conflictIdx} av ${conflictItems.length}`;

  $("#merge-fields").innerHTML = item.conflicts.map((c) => {
    const n = `cf-${c.field}`;
    return `
      <div class="conflict-row">
        <div class="conflict-field-name">${MERGE_LABELS[c.field] || c.field}</div>
        <label class="conflict-opt">
          <input type="radio" name="${n}" value="existing" checked>
          <span class="conflict-val"><strong>Behold:</strong> ${escapeHtml(fmtVal(c.existing))}</span>
        </label>
        <label class="conflict-opt">
          <input type="radio" name="${n}" value="imported">
          <span class="conflict-val new"><strong>Importer:</strong> ${escapeHtml(fmtVal(c.imported))}</span>
        </label>
      </div>`;
  }).join("");

  // «Fullfør» når det ikke finnes flere KONFLIKT-rader etter denne (køen kan ha
  // konfliktløse autofyll-rader til slutt som aldri vises — da ville en ren
  // posisjonssjekk vist «Neste» på den faktisk siste konflikten).
  const moreConflicts = queue.slice(index + 1).some((it) => it.conflicts.length > 0);
  $("#merge-next").textContent = moreConflicts ? "Neste" : "Fullfør";
}

function fmtVal(v) {
  if (v === null || v === undefined) return "(tom)";
  if (Array.isArray(v)) {
    if (!v.length) return "(tom)";
    // Verk bruker `title`, kilder `text`, musikkeksempler `label` — vis riktig
    // felt i stedet for rå JSON (samme feltprioritet som ui-edit.formatDiffValue).
    return v.map((i) => (typeof i === "object" && i
      ? (i.title || i.label || i.text || i.name || JSON.stringify(i))
      : i)).join(", ");
  }
  return String(v);
}

function collectCurrentChoices() {
  const item = mergeState.queue[mergeState.index];
  item.conflicts.forEach((c) => {
    const radio = document.querySelector(`input[name="cf-${c.field}"]:checked`);
    // Skriv KUN feltet når importert verdi velges. «Behold» skal ikke skrive
    // den eksisterende verdien tilbake (unødvendig Firestore-skriv + feilaktig
    // «oppdatert»-telling). autoFill-felter ligger allerede i resolved og røres
    // ikke her.
    if (radio?.value === "imported") item.resolved[c.field] = c.imported;
    else delete item.resolved[c.field];
  });
}

async function advanceMerge() {
  collectCurrentChoices();
  let next = mergeState.index + 1;
  while (next < mergeState.queue.length && !mergeState.queue[next].conflicts.length) next++;
  if (next < mergeState.queue.length) {
    mergeState.index = next;
    renderMergeConflict();
  } else {
    await finishMerge();
  }
}

async function bulkMerge(choice) {
  collectCurrentChoices();
  for (let i = mergeState.index; i < mergeState.queue.length; i++) {
    const item = mergeState.queue[i];
    item.conflicts.forEach((c) => {
      // Som collectCurrentChoices: «behold alt» skal ikke skrive eksisterende
      // verdier tilbake — bare importerte valg skrives.
      if (choice === "imported") item.resolved[c.field] = c.imported;
      else delete item.resolved[c.field];
    });
  }
  await finishMerge();
}

async function finishMerge() {
  mergeCommitting = true;
  closeAdminModal("modal-merge");
  try {
    let updated = 0;
    const added = await addArtistsBulk(
      mergeState.newArtists.map((a) => ({ proposedBy: "Eirik Sørbø", status: "active", ...a }))
    );
    let avsjekket = 0;
    for (const item of mergeState.queue) {
      if (Object.keys(item.resolved).length) {
        // Endret kort = ulest kort (v6.89): sjekken faller bort, med mindre
        // fila selv setter den (en sikkerhetskopi som gjenoppretter).
        const felt = { ...item.resolved };
        if (!("teacherChecked" in felt) && item.existing.teacherChecked === true) {
          felt.teacherChecked = false;
          avsjekket++;
        }
        await updateArtistFields(item.existing.id, felt);
        updated++;
      }
    }
    const parts = [];
    if (added)   parts.push(`${added} nye artister lagt til`);
    if (updated) parts.push(`${updated} artister oppdatert${avsjekket ? ` (sjekk fjernet på ${avsjekket}, siden kortet er endret)` : ""}`);
    if (parts.length) melding(parts.join(", ") + ".");
  } catch (err) {
    // Uten denne ville en skrivefeil midt i flettingen vært helt stille
    // (modalen er alt lukket, ingen success-alert kommer). Re-import av samme
    // fil er trygt: alt-lagte artister matches på navn og dupliseres ikke.
    console.error("Fletting feilet:", err);
    melding("Flettingen feilet: " + err.message +
      "\n\nNoen endringer kan være delvis lagret. Importer fila på nytt for å fullføre. Allerede lagrede artister dupliseres ikke.");
  } finally {
    mergeState.queue = []; mergeState.newArtists = []; mergeState.index = 0;
    mergeCommitting = false;
    // Slipper resten av importen løs — først NÅ er artistskrivingen ferdig.
    meldMergeFerdig(true);
  }
}
