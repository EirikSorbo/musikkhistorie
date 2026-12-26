// ============================================================================
//  SOLO — det som er lagret i nettleseren (v7.68)
// ----------------------------------------------------------------------------
//    { v: 1, maate, klokke, quizer: { "<id>": { runder: [{ tid, p, av }], runde } } }
//
//  runder er resultatene, p riktige av av. runde er quizen som pågår eller sist
//  ble ferdig, med spørsmålene i, så studenten kan fortsette uten å lese den på
//  nytt (solo-modell.js). maate og klokke er det studenten valgte sist.
//
//  Skilt fra solo-modell.js, så forsiden ikke laster quizkoden. Ren modul.
//  Hvor det ligger, vet bare js/egne/egne-lager.js.
// ============================================================================

export const SOLO_FORMAT = 1;
const RUNDER_MAKS = 20;       // resultater per quiz
const PAAGAAR_MAKS = 12;      // runder med spørsmål i, de nyeste

const erObjekt = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const erTid = (t) => Number.isFinite(t) && t > 0;

export const tomSolo = () => ({ v: SOLO_FORMAT, maate: "valg", klokke: 0, quizer: {} });
export const harSolo = (data) => Object.values(data.quizer).some((q) => q.runder.length);

const rensRunder = (liste) => (Array.isArray(liste) ? liste : [])
  .filter((r) => erTid(r?.tid) && Number.isInteger(r.p) && Number.isInteger(r.av) && r.av > 0 && r.p >= 0 && r.p <= r.av)
  .map(({ tid, p, av }) => ({ tid, p, av }))
  .sort((a, b) => a.tid - b.tid).slice(-RUNDER_MAKS);
const erSporsmal = (q) => erObjekt(q) && typeof q.question === "string" && Array.isArray(q.answers) && Array.isArray(q.solutions);
// Er noe i runden ødelagt, tas quizen på nytt. Resultatene står.
const erRunde = (r) => erObjekt(r) && erTid(r.tid) && Array.isArray(r.sporsmal) && r.sporsmal.length > 0 && r.sporsmal.every(erSporsmal)
  && Array.isArray(r.svar) && r.svar.length <= r.sporsmal.length && r.svar.every(erObjekt) && (!r.naa || (erObjekt(r.naa) && Array.isArray(r.naa.valg)));

export function normaliserSolo(raa) {
  const ut = tomSolo();
  if (["valg", "skjult", "skriv"].includes(raa?.maate)) ut.maate = raa.maate;
  if ([0, 15, 30, 60].includes(raa?.klokke)) ut.klokke = raa.klokke;
  if (!erObjekt(raa?.quizer)) return ut;
  const alle = Object.entries(raa.quizer).filter(([id, q]) => /^q[a-z0-9]{5,24}$/.test(id) && erObjekt(q));
  const nyeste = new Set(alle.filter(([, q]) => erRunde(q.runde)).sort((a, b) => b[1].runde.tid - a[1].runde.tid).slice(0, PAAGAAR_MAKS).map(([id]) => id));
  for (const [id, q] of alle) {
    const runder = rensRunder(q.runder);
    if (runder.length || nyeste.has(id)) ut.quizer[id] = { runder, ...(nyeste.has(id) ? { runde: q.runde } : {}) };
  }
  return ut;
}

export const soloFor = (data, id) => data.quizer[id] || { runder: [] };
export const sisteResultat = (data, id) => soloFor(data, id).runder.at(-1) || null;

// Endrer det som er lagret om én quiz.
export function settSolo(data, id, endring) {
  return normaliserSolo({ ...data, quizer: { ...data.quizer, [id]: { ...soloFor(data, id), ...endring } } });
}
export const medResultat = (data, id, resultat, runde) => settSolo(data, id, { runder: [...soloFor(data, id).runder, resultat], runde });

// Sikkerhetskopien har bare resultatene, ikke spørsmålene.
export const soloTilKopi = (data) => ({
  quizer: Object.fromEntries(Object.entries(data.quizer).filter(([, q]) => q.runder.length).map(([id, q]) => [id, { runder: q.runder }])),
});

export function flettSolo(data, kopi) {
  let ut = data, nye = 0;
  for (const [id, q] of Object.entries(kopi.quizer)) {
    const har = new Set(soloFor(ut, id).runder.map((r) => r.tid)), nytt = q.runder.filter((r) => !har.has(r.tid));
    if (!nytt.length) continue;
    nye += nytt.length;
    ut = settSolo(ut, id, { runder: [...soloFor(ut, id).runder, ...nytt] });
  }
  return { data: ut, nye };
}
