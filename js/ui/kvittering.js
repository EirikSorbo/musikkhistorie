// ============================================================================
//  KVITTERING — en kort linje nederst på skjermen (v7.60)
// ----------------------------------------------------------------------------
//  «Lagt til i «Uke 39»» når det brukeren gjorde, ikke synes der de er. Står
//  i fire sekunder (lengre for lengre tekster) og krever ingenting. Meldinger som må leses eller besvares,
//  hører hjemme i melding() og bekreft() (js/ui/ui-modal.js).
// ============================================================================

let tidtaker = null;

export function kvitter(tekst, ms = 4000) {
  let el = document.getElementById("kvittering");
  if (!el) {
    el = document.createElement("div");
    el.id = "kvittering";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  // Skjermleseren leser bare endringer i et felt som alt står på siden, så
  // teksten settes et øyeblikk etter at feltet er laget.
  clearTimeout(tidtaker);
  tidtaker = setTimeout(() => {
    el.textContent = tekst;
    el.classList.add("vis");
    tidtaker = setTimeout(() => el.classList.remove("vis"), ms);
  }, 50);
}
