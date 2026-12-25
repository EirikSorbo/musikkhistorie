// ============================================================================
//  MINE LISTER — «Legg til i liste» på kortene og radene (v7.60)
// ----------------------------------------------------------------------------
//  Bokmerket i kortenes tittellinje (og i spilleren), på artistkortene og
//  -radene og i spillelistene. Et trykk åpner en liten dialog med listene:
//  velg én, så legges kortet til, eller tas ut hvis det alt ligger der. Finnes
//  det ingen lister ennå, spør appen rett etter navnet på den første.
//
//  Fylt bokmerke betyr at kortet ligger i minst én liste. Hele funksjonen er
//  skjult for studentrollen til læreren slår den på (html.skjul-egne-lister,
//  js/felles/feature-flags.js).
//
//  Modulen importeres av js/ui/ui.js og må derfor ikke importere noe derfra.
//  Navnet på et kort slår vinduet opp (js/egne/mine-lister.js, `hentNavn`).
// ============================================================================

import { listeVis, listerMed, lagListe, leggTil, fjern, finnListe, sortert, tallTekst, LISTE_MAKS, POST_MAKS } from "./egne-modell.js";
import { lesLister, endreLister, LISTER_HENDELSE } from "./egne-lager.js";
import { folgKortene, hoderUten } from "../ui/hodeknapper.js";
import { modalOpen, modalClose, sporTekst, melding } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";
import { escapeHtml } from "../felles/util.js";

const BOKMERKE_STI = '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>';
const svg = (fyll) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="${fyll}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BOKMERKE_STI}</svg>`;
const BOKMERKE_SVG = svg("none");
const BOKMERKE_FYLT_SVG = svg("currentColor");
export const bokmerkeSvg = (fylt) => (fylt ? BOKMERKE_FYLT_SVG : BOKMERKE_SVG);

const TITTEL_UTEN = "Legg til i liste";
const TITTEL_IKKE = "Kan ikke ligge i en liste. Bare kort, tiår, sider og lytteeksempler kan lagres.";

function tilstand(vis) {
  const med = listerMed(lesLister(), vis);
  return {
    med: med.length > 0,
    tittel: !med.length ? TITTEL_UTEN : med.length === 1 ? `Ligger i «${med[0].navn}»` : `Ligger i ${med.length} lister`,
  };
}

function settTilstand(b, vis) {
  const { med, tittel } = tilstand(vis);
  b.classList.toggle("er-med", med);
  b.innerHTML = med ? BOKMERKE_FYLT_SVG : BOKMERKE_SVG;
  b.title = tittel;
  // Knappene på kort og rader bærer navnet, så skjermleseren hører hva det gjelder.
  b.setAttribute("aria-label", b.dataset.navn ? `${b.dataset.navn}: ${tittel}` : tittel);
}

// Knappen på et kort eller en rad. `knapp`: fotlinja på de fulle kortene, i
// samme form som utskriftsknappen ved siden av. Klikket fanges delegert.
export function listeKnappHtml({ vis, navn = "" }, { knapp = false } = {}) {
  const k = listeVis(vis);
  if (!k) return "";
  const { med, tittel } = tilstand(k);
  const klasse = `${knapp ? "btn ghost small utskrift-ikonknapp " : ""}kort-liste${med ? " er-med" : ""}`;
  return `<button type="button" class="${klasse}" data-liste-vis="${escapeHtml(k)}" data-navn="${escapeHtml(navn)}" title="${escapeHtml(tittel)}" aria-label="${escapeHtml(navn ? `${navn}: ${tittel}` : tittel)}" aria-haspopup="dialog">${med ? BOKMERKE_FYLT_SVG : BOKMERKE_SVG}</button>`;
}

// ----------------------------------------------------------------------------
//  Velgeren
// ----------------------------------------------------------------------------

const NY = Symbol("ny liste");

// Dialogen med listene. Løftet gir id-en til lista, NY, eller null.
function sporHvilken(post) {
  return new Promise((resolve) => {
    const data = lesLister();
    const iListe = new Set(listerMed(data, post.vis).map((l) => l.id));
    const m = document.createElement("div");
    m.className = "modal-backdrop";
    m.id = "modal-velg-liste";
    m.innerHTML = `<div class="modal modal-valg modal-melding modal-velg-liste">
      <div class="modal-head"><h2>Legg til i liste</h2></div>
      <p class="melding-tekst">${escapeHtml(post.navn)}</p>
      <div class="velg-liste-rader">${sortert(data).map((l) => `
        <button type="button" class="velg-liste-rad" data-id="${l.id}" aria-pressed="${iListe.has(l.id)}">
          <span class="velg-liste-navn">${escapeHtml(l.navn)}</span>
          <span class="velg-liste-info">${iListe.has(l.id) ? "Ta ut" : tallTekst(l)}</span>
          ${iListe.has(l.id) ? BOKMERKE_FYLT_SVG : BOKMERKE_SVG}
        </button>`).join("")}</div>
      <div class="modal-foot-right melding-knapper">
        <button type="button" class="btn small ghost" data-avbryt>Avbryt</button>
        <button type="button" class="btn small primary" data-ny>Ny liste</button>
      </div>
    </div>`;
    let ferdig = false;
    const avslutt = (verdi) => {
      if (ferdig) return;
      ferdig = true;
      m._beforeClose = null;
      m._skipBeforeClose = true;
      modalClose(m);
      m.remove();
      resolve(verdi);
    };
    m.addEventListener("click", (e) => {
      const rad = e.target.closest("[data-id]");
      if (rad) avslutt(rad.dataset.id);
      else if (e.target.closest("[data-ny]")) avslutt(NY);
      else if (e.target === m || e.target.closest("[data-avbryt]")) avslutt(null);
    });
    // Escape går via modalCloseTop til modalClose, altså gjennom kroken.
    m._beforeClose = () => { avslutt(null); return false; };
    document.body.append(m);
    modalOpen(m);
  });
}

export const ulagret = (tekst, lagret) => (lagret ? tekst : `${tekst}, men nettleseren lagrer ikke listene`);

// Spør om navnet og lager lista, eventuelt med et kort i. Gir id-en, eller null.
export async function nyListe(post = null) {
  const navn = await sporTekst("Navn på lista:", "", { tittel: "Ny liste", ok: "Lag liste" });
  if (!navn?.trim()) return null;
  let id = null;
  const lagret = endreLister((d) => {
    const r = lagListe(d, navn);
    id = r.id;
    return id && post ? leggTil(r.data, id, post).data : r.data;
  });
  if (!id) { melding(`Du har ${LISTE_MAKS} lister, og det er grensen. Slett en du ikke trenger, og prøv igjen.`); return null; }
  if (post) kvitter(ulagret(`Lagt til i «${finnListe(lesLister(), id).navn}»`, lagret));
  return id;
}

let hentNavn = (vis) => vis;

// Hele veien for ett kort: velg liste, legg til eller ta ut, og kvitter.
export async function velgListe(vis, navn = "") {
  const k = listeVis(vis);
  if (!k) return;
  const post = { vis: k, navn: navn || hentNavn(k) };
  if (!lesLister().lister.length) { await nyListe(post); return; }
  const valg = await sporHvilken(post);
  if (valg === NY) { await nyListe(post); return; }
  if (!valg) return;
  let gjort = "", listenavn = "";
  const lagret = endreLister((d) => {
    const l = finnListe(d, valg);
    listenavn = l?.navn || "";
    if (l?.poster.some((p) => p.vis === k)) { gjort = "ut"; return fjern(d, valg, k); }
    const r = leggTil(d, valg, post);
    gjort = r.status;
    return r.data;
  });
  if (gjort === "full") melding(`«${listenavn}» har ${POST_MAKS} kort, og det er grensen. Lag en ny liste.`);
  else if (gjort === "mangler") melding("Lista finnes ikke lenger. Den er trolig slettet i en annen fane.");
  else kvitter(ulagret(gjort === "ut" ? `Tatt ut av «${listenavn}»` : `Lagt til i «${listenavn}»`, lagret));
}

// ----------------------------------------------------------------------------
//  Knappen i tittellinja
// ----------------------------------------------------------------------------

function monter() {
  for (const head of hoderUten("liste-knapp")) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "liste-knapp btn ghost small";
    b.hidden = true;
    b.setAttribute("aria-haspopup", "dialog");
    b.innerHTML = BOKMERKE_SVG;
    b.addEventListener("click", () => velgListe(b.closest(".modal-backdrop")?.dataset.vis || ""));
    head.insertBefore(b, head.querySelector(".plan-pluss, .modal-lenke"));
  }
}

// Som utskriftsknappen: den står på alle kort med et mål, og er grået ut med
// forklaring når målet ikke kan ligge i en liste (varmekart, tidslinje …).
function oppdater(modal) {
  const b = modal?.querySelector?.(".modal-head .liste-knapp");
  if (!b) return;
  const vis = modal.dataset.vis || "";
  b.hidden = !vis;
  if (!vis) return;
  const k = listeVis(vis);
  b.disabled = !k;
  if (k) { settTilstand(b, k); return; }
  b.classList.remove("er-med");
  b.innerHTML = BOKMERKE_SVG;
  b.title = TITTEL_IKKE;
  b.setAttribute("aria-label", TITTEL_IKKE);
}

let koblet = false;

// Kalles av initMineLister på sidene med kort.
export function initListeKnapp({ navn }) {
  hentNavn = navn;
  if (koblet) return;
  koblet = true;
  folgKortene({ monter, oppdater });
  // Radene og kortene hopper selv over klikk på knapper, så kortet åpnes ikke.
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".kort-liste[data-liste-vis]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    velgListe(b.dataset.listeVis, b.dataset.navn);
  });
  document.addEventListener(LISTER_HENDELSE, () => {
    document.querySelectorAll(".modal-backdrop.open").forEach(oppdater);
    document.querySelectorAll(".kort-liste[data-liste-vis]").forEach((b) => settTilstand(b, b.dataset.listeVis));
  });
}
