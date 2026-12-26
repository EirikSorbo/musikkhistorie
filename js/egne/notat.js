// ============================================================================
//  NOTATER — ikonet og feltet på kortene og i spilleren (v7.63)
// ----------------------------------------------------------------------------
//  Ikonet i tittellinja åpner et felt øverst på kortet (under videoen i
//  spilleren). Det lagrer mens studenten skriver, når feltet forlates og når
//  siden lukkes, så det finnes ingen Lagre-knapp å glemme. Finnes det et notat,
//  står teksten på kortet, og et trykk på den åpner feltet igjen.
//
//  Feltet er bundet til kortet det ble åpnet for (`gjelder`). Bytter vinduet
//  mål mens studenten skriver (neste låt i køen starter av seg selv), blir
//  feltet stående på det gamle til det forlates, og sier hva det gjelder.
//
//  Bare for studentrollen, og bare når læreren har slått på «Mine lister»
//  (CSS, som «Hørt»-knappen). Notatene ligger i nettleseren
//  (js/egne/egne-lager.js) og sendes aldri noe sted.
// ============================================================================

import { listeVis } from "./egne-modell.js";
import { finnNotat, settNotat, slettNotat, NOTAT_TEGN, NOTAT_MAKS } from "./notat-modell.js";
import { lesNotater, endreNotater, NOTAT_HENDELSE } from "./egne-lager.js";
import { navnFor } from "./oppslag.js";
import { folgKortene, hoderUten } from "../ui/hodeknapper.js";
import { bekreft } from "../ui/ui-modal.js";
import { kvitter } from "../ui/kvittering.js";

const LAGRE_ETTER_MS = 600;
// Så mange tegn igjen før feltet begynner å telle ned.
const TELL_FRA = 200;
// Lengre titler får sin egen linje på mobil, der knappene tar det meste av
// bredden (.lang-tittel i css/styles.css).
const LANG_TITTEL = 24;

const ARK_STI = '<path d="M5 3h14a1 1 0 0 1 1 1v10l-6 7H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 21v-7h6"/>';
const svg = (linjer) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ARK_STI}${linjer ? '<path d="M8 8h8M8 12h4"/>' : ""}</svg>`;

const felt = new WeakMap();   // modalen → feltet dens: { el, gjelder, apen, tidtaker }

const kortNaa = (modal) => listeVis(modal.dataset.vis || "");

// ----------------------------------------------------------------------------
//  Feltet
// ----------------------------------------------------------------------------

let lopenr = 0;

function feltFor(modal) {
  const fra = felt.get(modal);
  if (fra?.el.isConnected) return fra;
  const id = `notat-${++lopenr}`;
  const el = document.createElement("section");
  el.className = "notat-felt";
  el.setAttribute("aria-label", "Notatet ditt");
  el.hidden = true;
  el.innerHTML = `
    <button type="button" class="notat-vist" title="Rediger notatet">
      <span class="notat-hode">Notatet ditt</span>
      <span class="notat-tekst"></span>
      <span class="notat-merke">Spør om dette i timen</span>
    </button>
    <div class="notat-rediger" hidden>
      <label for="${id}">Notatet ditt<span class="notat-gjelder"></span></label>
      <textarea id="${id}" rows="4" maxlength="${NOTAT_TEGN}" placeholder="Skriv det du vil huske. Det lagres bare i denne nettleseren."></textarea>
      <div class="notat-rad">
        <label><input type="checkbox"> Spør om dette i timen</label>
        <span class="notat-status" role="status"></span>
        <span class="notat-knapper">
          <button type="button" class="btn small ghost" data-notat="slett">Slett</button>
          <button type="button" class="btn small primary" data-notat="ferdig">Ferdig</button>
        </span>
      </div>
    </div>`;
  const under = modal.id === "modal-yt" && (modal.querySelector(".hort-boks") || modal.querySelector("#yt-ko"));
  (under || modal.querySelector(".modal-head")).after(el);
  const f = {
    modal, el, gjelder: null, apen: false, tidtaker: null,
    vist: el.querySelector(".notat-vist"), rediger: el.querySelector(".notat-rediger"),
    tekst: el.querySelector("textarea"), spor: el.querySelector('input[type="checkbox"]'), status: el.querySelector(".notat-status"),
  };
  felt.set(modal, f);
  f.vist.addEventListener("click", () => apne(f));
  f.tekst.addEventListener("input", () => {
    visStatus(f, "");
    clearTimeout(f.tidtaker);
    f.tidtaker = setTimeout(() => lagre(f), LAGRE_ETTER_MS);
  });
  f.spor.addEventListener("change", () => lagre(f));
  el.querySelector('[data-notat="ferdig"]').addEventListener("click", () => ferdig(f));
  el.querySelector('[data-notat="slett"]').addEventListener("click", () => sporSlett(f.gjelder, { foer: () => lukk(f), etter: () => lukkMedFokus(f) }));
  // Escape lukker feltet, ikke kortet bak.
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !f.apen) return;
    e.preventDefault();
    e.stopPropagation();
    ferdig(f);
  });
  el.addEventListener("focusout", (e) => {
    if (!f.apen || el.contains(e.relatedTarget)) return;
    lagre(f);
    // Vinduet har byttet kort mens det ble skrevet: nå følger feltet etter.
    if (f.gjelder !== kortNaa(modal)) { lukk(f); oppdater(modal); }
  });
  return f;
}

function visStatus(f, tekst) {
  const igjen = NOTAT_TEGN - f.tekst.value.length;
  const ny = igjen <= TELL_FRA ? `${igjen} tegn igjen` : tekst;
  if (f.status.textContent !== ny) f.status.textContent = ny;
}

function lagre(f) {
  clearTimeout(f.tidtaker);
  if (!f.apen || !f.gjelder) return;
  let status = "";
  const lagret = endreNotater((d) => {
    const r = settNotat(d, f.gjelder, { tekst: f.tekst.value, spor: f.spor.checked, navn: navnFor(f.gjelder) });
    status = r.status;
    return r.data;
  });
  if (status === "full") visStatus(f, `Du har ${NOTAT_MAKS} notater, og det er grensen. Slett et du ikke trenger.`);
  else if (!lagret) visStatus(f, "Nettleseren lagrer ikke notatet. Det forsvinner når du lukker siden.");
  else visStatus(f, finnNotat(lesNotater(), f.gjelder) ? "Lagret i nettleseren" : "");
}

function apne(f) {
  const n = finnNotat(lesNotater(), f.gjelder);
  f.apen = true;
  f.tekst.value = n?.tekst || "";
  f.spor.checked = !!n?.spor;
  visStatus(f, "");
  // Fokuset flyttes før teksten som ble trykket på, skjules.
  f.el.hidden = f.rediger.hidden = false;
  f.tekst.focus();
  f.tekst.setSelectionRange(f.tekst.value.length, f.tekst.value.length);
  tegn(f);
}

function lukk(f) {
  clearTimeout(f.tidtaker);
  f.apen = false;
  tegn(f);
}

// Lagrer og lukker, og setter fokuset der feltet åpnes igjen.
function ferdig(f) {
  lagre(f);
  lukkMedFokus(f);
}

function lukkMedFokus(f) {
  lukk(f);
  oppdater(f.modal);
  (f.vist.hidden || f.el.hidden ? f.modal.querySelector(".modal-head .notat-knapp") : f.vist)?.focus({ preventScroll: true });
}

// Spør og sletter. Brukes også av fanen Notater. `foer` kalles etter et ja,
// før notatet er borte, så et åpent felt ikke lagrer det igjen.
export async function sporSlett(vis, { foer = () => {}, etter = () => {} } = {}) {
  const n = finnNotat(lesNotater(), vis);
  if (n && !(await bekreft("Det kan ikke angres.", { tittel: `Slette notatet til «${navnFor(vis) || n.navn}»?`, ja: "Slett", farlig: true }))) return;
  foer();
  if (n) {
    endreNotater((d) => slettNotat(d, vis));
    kvitter("Notatet er slettet");
  }
  etter();
}

function tegn(f) {
  const n = f.gjelder && finnNotat(lesNotater(), f.gjelder);
  f.rediger.hidden = !f.apen;
  f.vist.hidden = f.apen || !n;
  f.el.hidden = !f.apen && !n;
  if (n) {
    f.vist.querySelector(".notat-tekst").textContent = n.tekst;
    f.vist.querySelector(".notat-merke").hidden = !n.spor;
  }
  const annet = f.apen && f.gjelder !== kortNaa(f.modal);
  f.rediger.querySelector(".notat-gjelder").textContent = annet ? ` til ${navnFor(f.gjelder)}` : "";
}

// ----------------------------------------------------------------------------
//  Ikonet i tittellinja
// ----------------------------------------------------------------------------

function monter() {
  for (const head of hoderUten("notat-knapp")) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "notat-knapp btn ghost small";
    b.hidden = true;
    b.addEventListener("click", () => {
      const modal = b.closest(".modal-backdrop");
      if (!kortNaa(modal)) return;
      const f = feltFor(modal);
      if (f.apen) { ferdig(f); return; }
      f.gjelder = kortNaa(modal);
      apne(f);
      oppdater(modal);
    });
    head.insertBefore(b, head.querySelector(".plan-pluss, .modal-lenke"));
  }
}

function oppdater(modal) {
  const b = modal?.querySelector?.(".modal-head .notat-knapp");
  if (!b) return;
  const k = kortNaa(modal);
  const n = k && finnNotat(lesNotater(), k);
  let f = felt.get(modal);
  b.hidden = !k;
  b.parentElement.classList.toggle("lang-tittel", !!k && (b.parentElement.querySelector("h2")?.textContent.length || 0) > LANG_TITTEL);
  if (!f && !n) { settIkon(b, false, false); return; }
  f = feltFor(modal);
  if (f.apen && f.gjelder !== k) {
    lagre(f);
    if (!f.el.contains(document.activeElement)) f.apen = false;
  }
  if (!f.apen) f.gjelder = k;
  tegn(f);
  settIkon(b, !!n, f.apen);
}

function settIkon(b, har, apen) {
  const tittel = har ? "Notatet ditt" : "Skriv et notat";
  b.classList.toggle("er-med", har);
  b.setAttribute("aria-expanded", String(apen));
  if (b.title === tittel) return;
  b.title = tittel;
  b.setAttribute("aria-label", tittel);
  b.innerHTML = svg(har);
}

const alleApne = (gjor) => document.querySelectorAll(".modal-backdrop.open").forEach(gjor);

let koblet = false;

// Kalles av initMineLister på sidene med kort.
export function initNotater() {
  if (koblet) return;
  koblet = true;
  folgKortene({
    monter, oppdater,
    lukket: (modal) => { const f = felt.get(modal); if (f?.apen) { lagre(f); lukk(f); } },
  });
  document.addEventListener(NOTAT_HENDELSE, () => alleApne(oppdater));
  // Siden lukkes eller legges i bakgrunnen mens det skrives (mobil).
  const lagreAlt = () => alleApne((m) => { const f = felt.get(m); if (f?.apen) lagre(f); });
  window.addEventListener("pagehide", lagreAlt);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") lagreAlt(); });
}
