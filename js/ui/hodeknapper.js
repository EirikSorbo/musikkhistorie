// ============================================================================
//  KNAPPER I KORTENES TITTELLINJE — den felles lytteren (v7.60)
// ----------------------------------------------------------------------------
//  «Ta med i utskriften» (js/utskrift/utskrift-utvalg.js) og «Legg til i
//  liste» (js/egne/liste-knapp.js) står i tittellinja på alle kort. Knappene
//  følger kortets mål, data-vis på modalen, som åpnerne setter. Denne modulen
//  ser åpning (class) og målbytte (data-vis) i alle modaler, også de som lages
//  etter oppstart, så ingen åpner må vite om knappene. Lå i
//  utskrift-utvalg.js til v7.59. Fra v7.62 brukes den også til å se hvilket
//  kort som står åpent (js/egne/historikk.js), og fra v7.63 av notatfeltet
//  (js/egne/notat.js).
// ============================================================================

const lyttere = [];
let observator = null;

// `monter` setter inn knappen i hodene som mangler den (skal være
// idempotent), og `oppdater(modal)` setter tilstanden i ett åpent kort.
// `lukket(modal)` kalles når et vindu er lukket.
export function folgKortene({ monter = () => {}, oppdater, lukket = () => {} }) {
  lyttere.push({ monter, oppdater, lukket });
  monter();
  document.querySelectorAll(".modal-backdrop.open").forEach(oppdater);
  if (observator || !("MutationObserver" in window)) return;
  observator = new MutationObserver((mutasjoner) => {
    for (const m of mutasjoner) {
      const el = m.target;
      if (!el.classList?.contains("modal-backdrop")) continue;
      if (m.attributeName === "class" && !el.classList.contains("open")) { lyttere.forEach((l) => l.lukket(el)); continue; }
      for (const l of lyttere) { l.monter(); l.oppdater(el); }
    }
  });
  observator.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class", "data-vis"] });
}

// Hodene som kan bære et mål (de har visningsknappen fra v5.22) og mangler
// knappen med klassen `klasse`.
export const hoderUten = (klasse) => [...document.querySelectorAll(".modal-backdrop .modal-head")]
  .filter((h) => h.querySelector(".modal-lenke") && !h.querySelector(`.${klasse}`));
