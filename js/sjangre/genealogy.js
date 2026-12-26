// ============================================================================
//  SJANGER- OG KOBLINGSKORTENE
// ----------------------------------------------------------------------------
//  Popupene som viser én sjanger (#modal-sjanger) og én kobling mellom to
//  sjangre. Delt av ALLE innganger: node- og båndklikk i slektstreet,
//  sjanger-chips på artistkortene, lærerens oversikt. Én kilde, så kortet ser
//  likt ut uansett hvor det åpnes fra.
//
//  Fila tegnet tidligere også selve kartet («Carta» i musicmap-stil, med
//  håndsatte koordinater). Det er pensjonert i v4.55: treet tegnes nå av
//  js/sjangre/genealogy-bundled.js med utregnet layout, fordi håndsatte koordinater
//  ikke kunne overleve at treet ble redigerbart for lærere.
// ============================================================================

import { wireAllLinks, medSelv } from "../felles/linkify.js";
import { SKJUL_I_STUDENTVISNING } from "../felles/feature-flags.js";
import { koblingSjekketOk } from "../felles/sjekket.js";
import { renderRichText } from "../felles/rich-text.js";
import { punkterHtml } from "../felles/punkter.js";
import { escapeHtml, buildKilderList, safeUrl } from "../felles/util.js";
import { resolveDesc, resolveDescAny, missingDesc, epokeFritekst } from "./genre-descriptions.js";
import { modalOpen } from "../ui/ui-modal.js";
import { renderGenreEditBtn, sekt, wireRelated, metaMerkeHtml, musicExampleLabel } from "../ui/ui-helpers.js";
import { sjangerSentrale } from "./sjanger-sentrale.js";
import { artistsInGenre } from "../felles/limits.js";
import { wireProposeFoot } from "../ui/ui-edit.js";
import { heatRow, heatStripHtml, heatAxisHtml, getHeatData } from "./heat-strip.js";
import { GENEALOGY, META_GENRE_COLOR, edgeKey, nodeColor, edgeExists } from "./genre-model.js";
import { ordneSjangerLerret } from "../visning/pres-sjanger.js";

// Main-beskrivelsen for en tre-sjanger. ÉN kilde, delt av visningen
// (showSjangerInfo under) og lærerens editor (teacher-content.js
// openSingleSubgenreModal) — de MÅ lese samme dokument.
//
// Oppslaget prøver både nodens label (l) og fulle navn (f), fordi 18 av 48
// noder har l≠f og eldre tekster kan ligge under fullnavnet. Skrivingen bruker
// derimot ALLTID labelen — den er doc-ID-en i genreDescriptions. Leste de to
// ulikt, ville editoren åpnet tom over en tekst som vises i popupen, og lagring
// ville lagd et duplikat under labelen.
// Epoke-linja øverst på sjangerkortet. Sannheten er de STRUKTURERTE årstallene
// (activeFrom/activeTo), som læreren kan rette og appen kan måle mot varmekartet.
// Fritekst-epoken er fallback for sjangre som ennå ikke har årstall.
//
// BEGGE kommer nå fra genreDescriptions (v4.64). Fram til da lå fritekst-epoken
// på treets node, og det gjorde at kortet og tidslinjen kunne vise ULIK epoke
// for samme sjanger: kortet leste årstallene, tidslinjen leste nodens era.
// Tomt sluttår betyr «fortsatt aktiv», ikke «ukjent»: en sjanger som lever i
// dag skal lese «ca. 1990–i dag», ikke stå med en åpen strek.
//
// «ca.» står ÉN gang, foran hele perioden: ingen sjanger begynner eller slutter
// et bestemt år, og tallene er lærerens anslag. Forbeholdet gjelder da begge
// endene, akkurat som på artistkortenes innflytelseslinje. (I v4.83 sto det
// foran begge årstallene — «ca. 1923–ca. 1942» leste stotrende.) «i dag» er
// uansett ikke omtrentlig.
export function eraYears(resolved) {
  const from = resolved?.activeFrom, to = resolved?.activeTo;
  if (!Number.isInteger(from)) return "";
  return `ca. ${from}–${Number.isInteger(to) ? to : "i dag"}`;
}

// Årstallene, eller fritekst-epoken når de mangler. Brukt av koblings-popupen,
// som bare har plass til ÉN epoke per sjanger. Sjangerkortet bruker eraLine.
export function eraText(resolved) {
  return eraYears(resolved) || resolved?.era || "";
}

// Epoke-linja på sjangerkortet: årstallene først, deretter «Epoke med ord» som
// en egen setning i samme linje — altså samme font og størrelse (v4.83).
// Friteksten er ikke lenger bare fallback: den sier noe årstallene ikke sier
// («midten av 1940-tallet»), og skal stå selv når årstallene er utfylt.
export function eraLine(resolved) {
  const aar = eraYears(resolved);
  // Friteksten utelates når den bare gjentar årstallene (v5.74): «ca. 1900»
  // eller «1930-tallet» ved siden av samme startår ga «ca. 1900–i dag. ca. 1900».
  const ord = epokeFritekst(resolved);
  if (!aar) return ord;
  if (!ord) return aar;
  return `${aar}. ${ord}`;
}

// Kuraterte lytteforslag for sjangeren. Sto som `t` på treets noder fram til
// v4.64 uten at noe leste dem — rundt 100 forfattede eksempler var usynlige.
// De er FRI TEKST («Cross Road Blues – Robert Johnson (1937)»), ikke lenker til
// artistkort: artistenes musicExamples er en annen ting, knyttet til kortet og
// til spillelistene.
function lyttHtml(lytt) {
  if (!lytt?.length) return "";
  return `<div class="gx-lytt">
    <p class="gx-lytt-head">Hør etter</p>
    <ul>${lytt.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>
  </div>`;
}

// Sentrale lytteeksempler for sjangeren (v7.28, js/sjangre/sjanger-sentrale.js):
// lytteeksempler som allerede finnes på artistene, merket «Sentral for
// sjangeren». Tittelen er en vanlig lytt-lenke (appens spiller tar den), og
// artistnavnet åpner artistkortet. Læreren får «Velg sentrale», også når lista
// er tom; studentene ser ingenting før noe er valgt.
function sentraleHtml(par, { velg = false } = {}) {
  if (!par.length && !velg) return "";
  const rader = par.map(({ a, m }) =>
    `<li><a class="lytt-lenke" href="${escapeHtml(safeUrl(m.url))}" target="_blank" rel="noopener">${escapeHtml(m.label || "Lytt")}</a>${escapeHtml(musicExampleLabel(m))} · <button type="button" class="gx-sentral-artist" data-related-id="${escapeHtml(String(a.id))}">${escapeHtml(a.name)}</button></li>`);
  return `<div class="gx-lytt gx-sentrale">
    <div class="gx-sentrale-hode"><p class="gx-lytt-head">Sentrale lytteeksempler</p>${velg ? `<button type="button" class="btn ghost small gx-velg-sentrale">Velg sentrale</button>` : ""}</div>
    ${rader.length ? `<ul>${rader.join("")}</ul>` : `<p class="muted gx-sentrale-tom">Ingen er valgt ennå.</p>`}
  </div>`;
}

export function resolveMainDesc(genreDescs, genreId) {
  const n = GENEALOGY.find((x) => x.l === genreId || x.f === genreId);
  return n
    ? resolveDescAny(genreDescs, [n.l, n.f], "main")
    : resolveDesc(genreDescs, genreId, "main");
}

// Varmelinja øverst på sjangerkortet: samme glidende stripe som i varmekartet,
// med tiårene over — så man ser sjangerens tyngdepunkt gjennom historien før man
// leser et eneste ord. Fargen følger ARVEREGELEN (nodeColor): metasjangeren
// eier fargen, noden bærer bare fam som unntak. Å lese n.fam rått ga grå
// stripe for 44 av 46 sjangre, mens varmekartet viste familiefargen.
//
// Vises kun for ekte tre-sjangre (n.g) og kun når nivåene faktisk er lastet:
// tre.html laster ikke innhold i det hele tatt, og da er en tom grå linje verre
// enn ingen linje. Er nivåene lastet, men sjangeren mangler rad, står stripa
// som «ingen data» med en forklarende linje under — samme sannhet som
// varmekartet forteller.
function heatStripBlock(n) {
  const heat = getHeatData();
  if (!n.g || !heat) return "";
  const vals = heatRow(heat, n.l);
  const color = nodeColor(n);
  const tom = vals.every((v) => v == null);
  return `<div class="gx-heat">${heatAxisHtml()}${heatStripHtml(color, vals)}` +
    (tom ? `<p class="gx-heat-missing">Ingen varmekart-nivåer for denne sjangeren ennå.</p>` : "") +
    `</div>`;
}

// Vis sjanger-beskrivelse i #modal-sjanger uten å laste hele kartet.
// opts: { root, genreDescs, onShowArtists }
// Kortet som står åpent nå (label + opts), så det kan tegnes på nytt når data
// lander etter at det ble åpnet. Sporet HER, ikke i sidene, fordi kortet åpnes
// fra flere innganger: sjanger-bobler, tre-noder og lærerens oversikt. Sporing i
// én av dem ville bare dekket den ene.
let openSjanger = null;

// Tegn det åpne sjangerkortet på nytt. Gjør ingenting hvis ingen står åpent, så
// den er trygg å kalle fra et hvilket som helst snapshot.
//
// `freshOpts` (valgfri) erstatter de lagrede opts før omtegningen. Uten den
// tegnes kortet med data-referansene fra ÅPNINGSØYEBLIKKET: subscribe-
// callbackene BYTTER referansene (state.genreDescs = descs), så de fangede
// opts så aldri en fersk beskrivelse — bare varmestripa ble ny (den leses fra
// modulnivå via getHeatData). Kallerne sender sjangerOpts(), som bygges fra
// gjeldende state ved hvert kall.
// Nullstiller «hvilket sjangerkort står åpent». Må kunne kalles utenfra:
// showGenreLevelInfo i ui.js tegner i SAMME modal, og lot openSjanger stå fra
// kortet før — et content-snapshot tegnet da det gamle kortet oppå det nye.
export function clearOpenSjanger() { openSjanger = null; }

export function refreshSjangerInfo(freshOpts) {
  if (!openSjanger) return false;
  if (freshOpts) openSjanger.opts = freshOpts;
  const modal = (openSjanger.opts.root || document).querySelector("#modal-sjanger");
  // Omtegning skal aldri HEVE kortet: ligger det modaler oppå (artistliste,
  // spilleliste …), ville modalOpen gitt kortet ny z-index og flyttet fokus.
  // Derfor reopen: false — showSjangerInfo tegner da uten å åpne når kortet
  // alt står åpent (v5.34, audit-funn 13: linja som lå her før var logisk
  // identisk med sjekken under og fanget ingenting).
  if (!modal?.classList.contains("open")) return false;
  return showSjangerInfo(openSjanger.label, openSjanger.opts, { reopen: false });
}

// `reopen: false` (kun fra refreshSjangerInfo over) tegner uten å heve en
// allerede åpen modal. Egen parameter, IKKE i opts: opts lagres i openSjanger
// og ville smittet alle senere omtegninger.
export function showSjangerInfo(label, opts = {}, { reopen = true } = {}) {
  const { root = document, genreDescs = {}, artists = [], techItems = [], genres = [], onArtistClick, onTechClick, onMainGenreClick, onShowArtists, onShowPlaylist, onShowTimeline, harTidslinje, onShowGallery, onVisITre, onEdit, onPropose, hasPendingEdit, onMainGenreCheck, onNotat, onVelgSentrale, quizKnapp, onQuizer, harSolo, onSolo } = opts;
  const map = Object.fromEntries(GENEALOGY.map((n) => [n.id, n]));
  const n = GENEALOGY.find((x) => x.l === label || x.f === label);
  if (!n) return false;
  const modal = root.querySelector("#modal-sjanger");
  const mTitle = root.querySelector("#sj-title");
  const mBody = root.querySelector("#sj-body");
  if (!modal || !mTitle || !mBody) return;

  modal.dataset.vis = `sjanger:${n.l}`;   // «Kopier lenke» (v5.22)

  // Tomme linjer utelates (v5.74): røttene har ingenting å vokse ut av, og 12
  // av 53 sjangre har ingen barn. En tankestrek som plassholder leste som et
  // hull i pensumet, også på lerretet i presentasjonen.
  // Sjangrene i slektskapslinjene er lenker (v5.92, brukerønske 2026-09-29;
  // de har vært ren tekst siden slektstreet kom i v1.39). Samme markup som
  // sjangerlenkene i beskrivelsene (linkify.js), så wireAllLinks under kobler
  // dem til onMainGenreClick, og de ser like ut overalt, i appen som på
  // lerretet. data-genre er nodens etikett, som showSjangerInfo slår opp på.
  // Uten onMainGenreClick blir navnet stående som tekst, ingen død lenke.
  const sjLenke = (node, reserve) => {
    const navn = escapeHtml(node?.f || reserve);
    return node && onMainGenreClick
      ? `<a class="genre-link" data-genre="${escapeHtml(node.l)}" tabindex="0" role="button">${navn}</a>`
      : navn;
  };
  // «Les om koblingen» ved hvert navn (v6.08, strukturgjennomgangen K2):
  // koblingsteksten mellom de to sjangrene, uten å måtte treffe båndet i
  // treet. Følger samme bryter som koblingstekstene (feature-flags.js): skjult
  // for studentene til brukeren har godkjent alle koblingene, alltid synlig
  // for læreren (onEdit). Bare der koblingen faktisk finnes i treet.
  const visKoblinger = !SKJUL_I_STUDENTVISNING.koblingsbeskrivelser || !!onEdit;
  const KOBLING_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 007.07 0l3-3a5 5 0 00-7.07-7.07l-1 1"/><path d="M14 11a5 5 0 00-7.07 0l-3 3a5 5 0 007.07 7.07l1-1"/></svg>';
  // «Bare sjekket innhold» (v6.89): bare koblinger med sjekket tekst.
  const koblingKnapp = (fra, til) => (visKoblinger && map[fra] && map[til] && edgeExists(edgeKey(fra, til))
      && (!!onEdit || koblingSjekketOk(edgeKey(fra, til), opts.edgeDescs)))
    ? ` <button type="button" class="gx-kobling-lenke" data-kobling-fra="${escapeHtml(fra)}" data-kobling-til="${escapeHtml(til)}" title="Les om koblingen ${escapeHtml(map[fra].l)} → ${escapeHtml(map[til].l)}" aria-label="Les om koblingen ${escapeHtml(map[fra].l)} til ${escapeHtml(map[til].l)}">${KOBLING_SVG}</button>`
    : "";
  const inf = n.p.map((p) => sjLenke(map[p], p) + koblingKnapp(p, n.id)).join(", ");
  const grewInto = GENEALOGY.filter((x) => x.p.includes(n.id)).map((x) => sjLenke(x) + koblingKnapp(n.id, x.id)).join(", ");
  const reactAgainst = (n.rx || []).map((p) => sjLenke(map[p], p));
  const reactedBy = GENEALOGY.filter((x) => (x.rx || []).includes(n.id)).map((x) => sjLenke(x));
  const relasjoner = [
    inf ? `<p class="gx-rel"><strong>Vokste ut av:</strong> ${inf}</p>` : "",
    reactAgainst.length ? `<p class="gx-rel gx-react-rel"><strong>Motreaksjon mot:</strong> ${reactAgainst.join(", ")}</p>` : "",
    grewInto ? `<p class="gx-rel"><strong>Førte videre til:</strong> ${grewInto}</p>` : "",
    reactedBy.length ? `<p class="gx-rel gx-react-rel"><strong>Reaksjoner mot denne:</strong> ${reactedBy.join(", ")}</p>` : "",
  ].filter(Boolean).join("\n    ");
  // Tre-noder er på «main»-nivå. Hent beskrivelse/kilder nivå-bevisst — kun
  // fra data (ingen fallback; mangler teksten, vises missingDesc under).
  // Delt resolver med lærerens editor, så de aldri leser ulike dokumenter.
  const resolved = resolveMainDesc(genreDescs, n.l);
  const descText = resolved.description;
  const kilderHtml = buildKilderList(resolved.kilder, "Kilder");

  const btnArea = [
    (n.g && onShowArtists) ? `<button type="button" class="btn ghost small gx-artists-btn">Artister</button>` : "",
    (n.g && onShowPlaylist) ? `<button type="button" class="btn ghost small gx-playlist-btn">Spilleliste</button>` : "",
    // Bare når tidslinja har en seksjon for sjangeren (harTidslinje, v6.23).
    (n.g && onShowTimeline && (!harTidslinje || harTidslinje(n.l))) ? `<button type="button" class="btn ghost small gx-timeline-btn">Artisttidslinje</button>` : "",
    // Artistgalleriet (v5.96; i appen også fra v5.97, brukerønske 2026-10-01).
    (n.g && onShowGallery) ? `<button type="button" class="btn ghost small gx-galleri-btn">Galleri</button>` : "",
    // «Vis i slektstreet» (v6.08, S8): fra kortet tilbake til sjangerens plass.
    onVisITre ? `<button type="button" class="btn ghost small gx-tre-btn">Vis i slektstreet</button>` : "",
    // Quizene på sjangeren (v7.65), bare for læreren.
    (n.g && onQuizer && quizKnapp?.(n.id)) ? `<button type="button" class="btn ghost small gx-quiz-btn">${escapeHtml(quizKnapp(n.id))}</button>` : "",
    // Quizene studentene kan ta selv (v7.68). Skjult i lærerens visning (CSS).
    (n.g && harSolo?.(n.id)) ? `<button type="button" class="btn ghost small gx-solo-btn">Ta quiz</button>` : "",
  ].filter(Boolean).join(" ");

  const lc = { artists, techItems, genres, onArtistClick, onTechClick, onMainGenreClick, plateselskaper: opts.plateselskaper, onPlateselskapClick: opts.onPlateselskapClick };
  // Kortets egen sjanger lenkes ikke i teksten (v6.05, K7).
  const lcSelv = medSelv(lc, { genre: [n.l, n.f] });
  // Artistene i sjangeren som navneliste (v5.89, brukerønske 2026-09-29):
  // samme utvalg og rekkefølge som «Artister»-knappen under (artistsInGenre),
  // bare navnet. Vises bare på lerretet, i en egen spalte til høyre for
  // punktene (js/visning/pres-sjanger.js); CSS skjuler den i appen, der knappen er
  // inngangen. Et navn åpner artistkortet, som de beslektede artistene.
  const iSjangeren = n.g ? artistsInGenre(artists, n.l) : [];
  // --sj-farge (v5.90): sjangerens farge, den samme som varmestripa, til
  // streken og overskriften i sidespalta (se .sj-artister i styles.css).
  const artisterHtml = iSjangeren.length ? `<div class="sj-artister" style="--sj-farge:${escapeHtml(nodeColor(n))}">
      <h4 class="related-head">Artister</h4>
      <ul class="sj-artister-liste">${iSjangeren.map((a) =>
        `<li><button type="button" class="sj-artist" data-related-id="${escapeHtml(String(a.id))}">${escapeHtml(a.name)}</button></li>`).join("")}</ul>
    </div>` : "";
  openSjanger = { label, opts };
  mTitle.textContent = n.f;
  // data-sekt-merkene styrer detaljnivået i presentasjonsvisningen (v5.24).
  // Knapperaden (Artister/Spilleliste/Tidslinje) er navigasjon og står alltid.
  mBody.innerHTML = `
    ${n.g ? metaMerkeHtml(n.g, META_GENRE_COLOR[n.g]) : ""}
    ${sekt("stripe", heatStripBlock(n))}
    ${sekt("era", `<p class="gx-era">${escapeHtml(eraLine(resolved))}</p>`)}
    ${sekt("punkter", punkterHtml(resolved.punkter, lcSelv))}
    ${sekt("beskrivelse", `<div class="gx-desc rt">${descText ? renderRichText(descText, lcSelv) : `<span class="gx-missing">${missingDesc("main")}</span>`}</div>`)}
    ${sekt("sentrale", n.g ? sentraleHtml(sjangerSentrale(artists, n.l), { velg: !!onVelgSentrale }) : "")}
    ${sekt("lytt", (onEdit || !SKJUL_I_STUDENTVISNING.horEtter) ? lyttHtml(resolved.lytt) : "")}
    ${sekt("relasjoner", relasjoner)}
    ${sekt("artister", artisterHtml)}
    ${sekt("kilder", kilderHtml)}
    ${btnArea ? `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px">${btnArea}</div>` : ""}`;
  // Spaltene (tekst til venstre, artistene til høyre) også i appen (v6.05,
  // strukturgjennomgangen K4): før sto lista bare på lerretet, og en tredel av
  // kortet sto tom. Samme oppsett som presentasjonen, så de aldri spriker.
  ordneSjangerLerret(modal);
  wireAllLinks(mBody, lc);
  wireRelated(mBody, lc);
  const b = mBody.querySelector(".gx-artists-btn");
  if (b) b.addEventListener("click", () => onShowArtists({ label: n.l }));
  const bp = mBody.querySelector(".gx-playlist-btn");
  if (bp) bp.addEventListener("click", () => onShowPlaylist({ label: n.l, fullName: n.f, node: n }));
  const bt = mBody.querySelector(".gx-timeline-btn");
  if (bt) bt.addEventListener("click", () => onShowTimeline({ label: n.l }));
  const bg = mBody.querySelector(".gx-galleri-btn");
  if (bg) bg.addEventListener("click", () => onShowGallery({ label: n.l }));
  const btre = mBody.querySelector(".gx-tre-btn");
  if (btre) btre.addEventListener("click", () => onVisITre(n.l));
  mBody.querySelector(".gx-quiz-btn")?.addEventListener("click", () => onQuizer(n.id));
  mBody.querySelector(".gx-solo-btn")?.addEventListener("click", () => onSolo(n.id));
  mBody.querySelector(".gx-velg-sentrale")?.addEventListener("click", () => onVelgSentrale(n.l, n.f || n.l));
  mBody.querySelectorAll(".gx-kobling-lenke").forEach((b) =>
    b.addEventListener("click", () => showEdgeInfo(b.dataset.koblingFra, b.dataset.koblingTil, opts)));
  // Rediger (lærer): n.l er doc-ID-en i genreDescriptions — samme ID som
  // «Foreslå endring» under bruker, så begge veier treffer samme dokument.
  // Notater (v6.58): onNotat kommer fra sjangerOpts() (explore-context.js),
  // som bare teacher.js fyller — modulen her importerer ALDRI
  // js/visning/pres-notater.js selv (den drar med seg Firestore-SDK-en fra
  // CDN-en, og ville brutt node-testene som laster genealogy.js direkte).
  renderGenreEditBtn(root, onEdit ? () => onEdit(n.l, "main") : null,
    onNotat ? () => onNotat("sjanger", n.l, n.f || n.l) : null);
  // Lærerens sjekk-knapp bygges HER, som de andre lærer-elementene. Den ble
  // tidligere appendet utenfra etter klikk, og forsvant derfor ved hver
  // omtegning (mBody.innerHTML settes på nytt) uten å bli lagt tilbake.
  if (onMainGenreCheck) onMainGenreCheck(n.l);
  // Foreslå endring (student). entityId = n.l — SAMME dokument-ID som lærer-
  // redigering bruker (tidligere n.f, som traff et annet dokument). Nivået
  // «main» følger med så godkjenning skriver til riktig nivåfelt.
  // currentValues må bære ALLE feltene forslagsskjemaet har (også kilder og
  // epoke-årstallene) — bare description ga tomme kilderader over eksisterende
  // kilder, en falsk «kilder: []»-diff i hvert forslag, og kildetap ved
  // godkjenning. Foten kobles av den DELTE wireProposeFoot (ui-edit.js) —
  // showGenreLevelInfo i ui.js bruker samme hjelper for samme modal, og en
  // lokal kopi her hadde alt begynt å leve sitt eget liv.
  wireProposeFoot(root, onPropose, hasPendingEdit, "subgenre", n.l, n.f, {
    description: descText || "",
    kilder: resolved.kilder || [],
    activeFrom: resolved.activeFrom ?? null,
    activeTo: resolved.activeTo ?? null,
    era: resolved.era || "",
  }, "main");
  // Brukerstartede åpninger hever kortet som før; en snapshot-omtegning av et
  // åpent kort (reopen: false) lar z-index og fokus stå (audit-funn 13).
  if (reopen || !modal.classList.contains("open")) modalOpen(modal);
  return true;
}

// Vis koblings-beskrivelse (en strek i treet) i #modal-sjanger. Tekstene bor i
// Firestore-samlingen edgeDescriptions (doc-ID = edgeKey(fra, til)) — ingen
// fallback i koden; mangler teksten, vises en tydelig mangler-melding (samme
// prinsipp som sjangerbeskrivelsene). opts: { root, edgeDescs, artists,
// techItems, genres, onArtistClick, onTechClick, onMainGenreClick, onEditEdge }
export function showEdgeInfo(fromId, toId, opts = {}) {
  const { root = document, edgeDescs = {}, genreDescs = {}, artists = [], techItems = [], genres = [], onArtistClick, onTechClick, onMainGenreClick, onEditEdge } = opts;
  // MIDLERTIDIG stengt for studenter (feature-flags.js): koblingsteksten er
  // ikke kvalitetssikret ennå. Lærersignalet er onEdit, IKKE onEditEdge:
  // sjangerOpts() sender aldri onEditEdge til treet (den hører til Oversikten),
  // så onEditEdge her ville stengt koblingene for læreren også.
  if (SKJUL_I_STUDENTVISNING.koblingsbeskrivelser && !opts.onEdit) return false;
  const map = Object.fromEntries(GENEALOGY.map((n) => [n.id, n]));
  const a = map[fromId], b = map[toId];
  if (!a || !b) return false;
  // Begge NODENE kan finnes uten at KANTEN gjør det (re-parenting etterlater
  // dokumentet). Popupen tegnet da glatt en «Avstamning / påvirkning» treet
  // ikke lenger viser.
  if (!edgeExists(edgeKey(fromId, toId))) return false;
  // «Bare sjekket innhold» (v6.89): uten sjekket tekst er det ingenting å vise.
  if (!opts.onEdit && !koblingSjekketOk(edgeKey(fromId, toId), edgeDescs)) return false;
  const modal = root.querySelector("#modal-sjanger");
  const mTitle = root.querySelector("#sj-title");
  const mBody = root.querySelector("#sj-body");
  if (!modal || !mTitle || !mBody) return false;

  // Koblings-popupen overtar SAMME modal som sjangerkortet. Uten dette ble
  // `openSjanger` stående fra kortet som sto åpent før, og et content-snapshot
  // (refreshSjangerInfo) tegnet da sjangerkortet oppå den åpne koblingen.
  openSjanger = null;

  // «Kopier lenke» (v5.22): samme id-form som søkets koblingstreff (edgeKey).
  modal.dataset.vis = `kobling:${edgeKey(fromId, toId)}`;

  const react = (b.rx || []).includes(fromId);
  const doc = edgeDescs[edgeKey(fromId, toId)] || {};
  const descText = doc.description || "";
  const kilderHtml = buildKilderList(doc.kilder, "Kilder");

  // Sjanger-knappene åpner de to sjangrenes egne popuper (samme rute som
  // sjanger-tags), så koblingen alltid kan leses i sammenheng.
  const genreBtns = onMainGenreClick
    ? `<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn ghost small gx-edge-from-btn">Om ${escapeHtml(a.l)}</button>
        <button type="button" class="btn ghost small gx-edge-to-btn">Om ${escapeHtml(b.l)}</button>
        ${onEditEdge ? `<button type="button" class="btn ghost small gx-edge-edit-btn">Rediger</button>` : ""}
      </div>`
    : "";

  const lc = { artists, techItems, genres, onArtistClick, onTechClick, onMainGenreClick, plateselskaper: opts.plateselskaper, onPlateselskapClick: opts.onPlateselskapClick };
  mTitle.textContent = `${a.f} → ${b.f}`;
  mBody.innerHTML = `
    <p class="gx-era">${react ? "Motreaksjon" : "Avstamning / påvirkning"} · ${escapeHtml(eraText(resolveMainDesc(genreDescs, a.l)))} → ${escapeHtml(eraText(resolveMainDesc(genreDescs, b.l)))}</p>
    <div class="gx-desc rt">${descText ? renderRichText(descText, lc) : `<span class="gx-missing">${missingDesc("kobling")}</span>`}</div>
    ${kilderHtml}
    ${genreBtns}`;
  wireAllLinks(mBody, lc);
  const bf = mBody.querySelector(".gx-edge-from-btn");
  if (bf) bf.addEventListener("click", () => onMainGenreClick(a.l));
  const bt2 = mBody.querySelector(".gx-edge-to-btn");
  if (bt2) bt2.addEventListener("click", () => onMainGenreClick(b.l));
  const be2 = mBody.querySelector(".gx-edge-edit-btn");
  if (be2) be2.addEventListener("click", () => onEditEdge(fromId, toId));

  // «Foreslå endring»-foten og Rediger-ikonet i hodet gjelder sjanger-
  // beskrivelser — nullstill begge her, så de ikke blir stående igjen fra en
  // tidligere sjanger-popup i samme modal og redigerer feil sjanger.
  // (Koblingen har sin egen Rediger-knapp i kroppen, .gx-edge-edit-btn.)
  const foot = root.querySelector("#sj-foot");
  if (foot) foot.style.display = "none";
  renderGenreEditBtn(root, null);

  modalOpen(modal);
  return true;
}
