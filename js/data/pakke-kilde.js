// ============================================================================
//  SAMLEPAKKEN TIL STUDENTENE: LESINGEN (v7.54, fase 2 i planen av 2026-11-17)
// ----------------------------------------------------------------------------
//  Studentsidene (shared-data.js) og forslagsskjemaet (student.js) leser
//  pakken i config/studentpakke* i stedet for samlingene: rundt 15 lesinger
//  ved en kald lasting i stedet for 700 til 900. Avgjørelsene (gyldig pakke,
//  reserve, bare nye utgaver) tas i lagPakkeMottak (studentpakke-modell.js),
//  som testes i Node. Her kobles den til Firestore.
//
//  Ved reserve stoppes lytteren, og siden leser samlingene direkte.
//  Tidsstemplene (createdAt på artistene) gjenskapes som Firestores egne
//  Timestamp, så de er av samme type som ved direkte lesing.
// ============================================================================

import { lyttStudentpakke, lagTidsstempel } from "./store.js";
import { lagPakkeMottak } from "./studentpakke-modell.js";

// onData(raa), onReserve(grunn), onKontakt(fersk). Gir en stoppfunksjon.
export function lyttPakken({ onData, onReserve, onKontakt }) {
  let avmeld = null;
  let stoppet = false;
  const stopp = () => {
    if (stoppet) return;
    stoppet = true;
    mottak.stopp();
    avmeld?.();
  };
  const mottak = lagPakkeMottak({
    onData,
    onKontakt,
    lagTid: lagTidsstempel,
    onReserve: (grunn) => {
      stopp();
      onReserve(grunn);
    },
  });
  avmeld = lyttStudentpakke((s) => mottak.snapshot(s), (e) => {
    console.warn("Fikk ikke lest studentversjonen:", e?.code || "", e?.message || e);
    mottak.feil(e);
  });
  if (stoppet) avmeld();
  return stopp;
}
