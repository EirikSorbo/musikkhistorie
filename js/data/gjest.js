// ============================================================================
//  GJESTEVISNING (v7.56, brukerbestilling 2026-12-15)
// ----------------------------------------------------------------------------
//  Folk læreren viser appen til, kan se lærervisningen uten innlogging, men
//  ikke endre noe. Gjestekoden i js/gate.js setter window.__pensumGate.gjest.
//
//  Denne modulen har det som er felles for sidene:
//   • erGjestemodus(): gjestekoden er godtatt i denne nettleseren.
//   • GjestFeil og meldBlokkert(): store.js stopper all skriving i
//     gjestemodus (med mindre læreren er innlogget), og gjesten får en kort
//     beskjed øverst i stedet for en feilmelding.
//   • skjulStudentdata(): fornavnet studenten oppga, kommentarene,
//     tilbakemeldingene og returkodene tas bort før gjesten ser dem.
//   • avsluttGjest(): glemmer gjestekoden i denne nettleseren.
//
//  Databasereglene avviser uansett skriving fra andre enn læreren
//  (isTeacher() i firestore.rules). Sperren i datalaget gjør at ingenting
//  prøves, og at gjesten forstår hvorfor ingenting skjer.
// ============================================================================

export const GJEST_NOKKEL = "pensum-gjest";
export const BLOKKERT_TEKST = "Gjestevisning: endringen ble ikke lagret.";
export const SKJULT_NAVN = "(navn skjult)";
export const SKJULT_KODE = "(skjult)";

export function erGjestemodus() {
  return globalThis.__pensumGate?.gjest === true;
}

export class GjestFeil extends Error {
  constructor() {
    super(BLOKKERT_TEKST);
    this.name = "GjestFeil";
    this.code = "gjest";
  }
}

// Beskjeden står øverst i fire sekunder. Flere forsøk etter hverandre
// forlenger den, i stedet for å stable nye.
let skjulTid = null;
export function meldBlokkert({ dok = globalThis.document, varighet = 4000 } = {}) {
  if (!dok?.body) return;
  let el = dok.getElementById("gjest-beskjed");
  if (!el) {
    el = dok.createElement("div");
    el.id = "gjest-beskjed";
    el.className = "gjest-beskjed";
    el.setAttribute("role", "status");
    dok.body.appendChild(el);
  }
  el.textContent = BLOKKERT_TEKST;
  el.hidden = false;
  clearTimeout(skjulTid);
  skjulTid = setTimeout(() => { el.hidden = true; }, varighet);
}

// En kopi uten det studentene har skrevet til læreren. Feltene som ikke
// finnes på objektet, legges ikke til.
export function skjulStudentdata(obj) {
  if (!obj || typeof obj !== "object") return obj;
  const ut = { ...obj };
  if (ut.proposedBy && ut.proposedBy !== "Anonym") ut.proposedBy = SKJULT_NAVN;
  if ("studentComment" in ut) ut.studentComment = "";
  if ("teacherFeedback" in ut) ut.teacherFeedback = "";
  if (ut.returKode) ut.returKode = SKJULT_KODE;
  if (ut.innsendtKode) ut.innsendtKode = SKJULT_KODE;
  return ut;
}

export function avsluttGjest() {
  for (const lager of ["localStorage", "sessionStorage"]) {
    try { globalThis[lager]?.removeItem(GJEST_NOKKEL); } catch { /* lagring sperret: ingenting å glemme */ }
  }
  if (globalThis.__pensumGate) globalThis.__pensumGate.gjest = false;
}
