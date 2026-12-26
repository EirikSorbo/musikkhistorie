// ============================================================================
//  MINE LISTER — byggeklossene vinduene deler (v7.62, lå i mine-lister.js)
// ----------------------------------------------------------------------------
//  Vinduene i js/egne/ (og quizene, v7.65) lages første gang de åpnes, i samme
//  store ramme som innholdskortene (v7.70, brukerønske). Radene i «Sett og hørt»
//  flytter på seg mens et kort står åpent oppå. Derfor beholdes knappen på
//  raden når lista tegnes på nytt, så fokuset finner tilbake til den.
// ============================================================================

import { setupModal, initModalHeaders } from "../ui/ui-modal.js";
import { escapeHtml } from "../felles/util.js";

export function byggVindu(id, tittel, kropp, klasse = "modal-innhold modal-mine-lister") {
  const wrap = document.createElement("div");
  wrap.innerHTML = `<div class="modal-backdrop" id="${id}">
  <div class="modal ${klasse}">
    <div class="modal-head">
      <h2 id="${id}-tittel">${tittel}</h2>
      <button class="modal-close btn ghost small">✕</button>
    </div>
    <div class="vindu-kropp">${kropp}</div>
  </div>
</div>`;
  const m = wrap.firstElementChild;
  document.body.appendChild(m);
  setupModal(m);
  initModalHeaders();
  return m;
}

export const erApen = (id) => !!document.getElementById(id)?.classList.contains("open");

// Radene i en <ul>: { nokkel, klasse, navn, inni, etter, borte }. `inni` er det
// som står i knappen, og `etter` det som står ved siden av den. `navn` er for
// skjermleseren når innholdet i knappen ikke sier nok. `borte`: raden kan ikke
// åpnes, så innholdet står uten knapp.
export function settRader(ul, rader) {
  const fokus = document.activeElement;
  const plass = [...ul.children].findIndex((li) => li.contains(fokus));
  const gamle = new Map([...ul.children].map((li) => [li.dataset.rad, li]));
  ul.replaceChildren(...rader.map((r) => {
    const tag = r.borte ? "span" : "button";
    let li = gamle.get(r.nokkel);
    if (li?.firstElementChild.localName !== tag) {
      li = document.createElement("li");
      li.dataset.rad = r.nokkel;
      li.innerHTML = `<${tag}${r.borte ? "" : ' type="button"'}></${tag}>${r.etter || ""}`;
    }
    li.className = r.radklasse || "ml-post";
    const b = li.firstElementChild;
    b.className = r.klasse;
    if (r.navn) b.setAttribute("aria-label", r.navn);
    if (li._inni !== r.inni) { b.innerHTML = r.inni; li._inni = r.inni; }
    return li;
  }));
  if (plass === -1 || fokus === document.activeElement) return;
  // Er raden borte, går fokuset til den som har tatt plassen.
  const neste = ul.children[Math.min(plass, ul.children.length - 1)];
  const nabo = neste && [...neste.querySelectorAll("button")].pop();
  (ul.contains(fokus) ? fokus : nabo)?.focus({ preventScroll: true });
}

// Typen og navnet på en rad som åpner et kort.
export const typeOgNavn = (type, navn) =>
  `<span class="ml-type">${escapeHtml(type)}</span><span class="ml-navn">${escapeHtml(navn)}</span>`;
