// ============================================================================
//  KONTAKTVAKT: varsel når appen ikke når databasen (v7.53)
// ----------------------------------------------------------------------------
//  Brukerbestilling 2026-12-03. Under en visning den morgenen nådde ingen
//  forespørsler fra appen Google mellom kl. 09.00 og 09.18 (Cloud Monitoring),
//  og KI-erklæringen sto på «Laster innhold …» uten forklaring. Firestore
//  melder ingen feil når nettet er borte: lytterne prøver igjen i det stille.
//  Last-vakten (js/load-guard.js) dekker bare at Firebase-SDK-en ikke laster,
//  og feilbanneret (wireFirestoreErrorBanner) bare avslag fra databasen.
//
//  Vakten følger om serveren har svart for kilden siden leser fra: pakken
//  (v7.54) eller, ved direkte lesing, sjekkene (lyttServerkontakt i store.js).
//  shared-data.js kobler den til. Har serveren ikke svart etter VENT_MS, vises
//  et varsel øverst, over vinduene, så det synes også når et kort står åpent.
//  Det forsvinner av seg selv når kontakten er tilbake, og kommer igjen om den
//  blir borte senere (Firestore går over til cachen etter rundt 10 sekunder
//  uten svar).
//
//  Modulen importerer ikke datalaget: shared-data.js sender inn lytteren, så
//  logikken kan testes i Node (tests/unit/kontakt-vakt.test.js).
// ============================================================================

export const VENT_MS = 12000;

// Teksten i varselet. paaNett: navigator.onLine (false er sikkert, true er
// det ikke). harInnhold: innholdet står fra cachen i nettleseren.
export function kontaktMelding({ paaNett = true, harInnhold = false } = {}) {
  const aarsak = paaNett
    ? "Får ikke kontakt med databasen. Sjekk nettforbindelsen."
    : "Maskinen er ikke koblet til nettet.";
  const folge = harInnhold
    ? "Du ser innholdet som er lagret i nettleseren, og nye endringer kommer når kontakten er tilbake."
    : "Innholdet lastes inn av seg selv når kontakten er tilbake.";
  return `${aarsak} ${folge}`;
}

function varselElement() {
  let el = document.getElementById("kontakt-varsel");
  if (!el) {
    el = document.createElement("div");
    el.id = "kontakt-varsel";
    el.className = "kontakt-varsel";
    el.setAttribute("role", "status");
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

function visVarsel(tekst, harInnhold) {
  const el = varselElement();
  el.classList.toggle("lagret", harInnhold);
  if (el.textContent !== tekst) el.textContent = tekst;
  el.hidden = false;
}

function skjulVarsel() {
  const el = document.getElementById("kontakt-varsel");
  if (el) el.hidden = true;
}

// lytt(callback, onError): kaller callback(true) når serveren har svart og
// callback(false) når dataene bare kommer fra cachen. harInnhold() leses hver
// gang varselet tegnes, så teksten følger med når cachen lander.
export function startKontaktvakt({
  lytt,
  harInnhold = () => false,
  vent = VENT_MS,
  paaNett = () => typeof navigator === "undefined" || navigator.onLine !== false,
  vis = visVarsel,
  skjul = skjulVarsel,
} = {}) {
  let kontakt = false;
  let stoppet = false;
  let synlig = false;
  let tidtaker = null;
  let tikker = null;

  const tegn = () => {
    const innhold = !!harInnhold();
    vis(kontaktMelding({ paaNett: paaNett(), harInnhold: innhold }), innhold);
  };
  const ned = () => {
    clearTimeout(tidtaker); tidtaker = null;
    clearInterval(tikker); tikker = null;
    if (synlig) { synlig = false; skjul(); }
  };
  const opp = () => {
    tidtaker = null;
    if (kontakt || stoppet) return;
    synlig = true;
    tegn();
    tikker = setInterval(tegn, 2000);
  };
  const vurder = () => {
    if (kontakt || stoppet) return ned();
    if (!synlig && !tidtaker) tidtaker = setTimeout(opp, vent);
  };

  // En lesefeil (kvoten, reglene) forklares av feilbanneret, ikke her.
  lytt((k) => { kontakt = !!k; vurder(); }, () => { stoppet = true; vurder(); });
  vurder();
  return { stopp: () => { stoppet = true; ned(); } };
}
