// ============================================================================
//  MINE LISTER — en liste som lenke (v7.61)
// ----------------------------------------------------------------------------
//  Lenka inneholder selve lista, så ingenting lagres hos oss når noen deler:
//
//    index.html#liste=<JSON, komprimert (deflate) og skrevet med base64url>
//
//  Det som står etter «#», sender ikke nettleseren til serveren. Navnene er
//  med, så mottakeren ser hva et kort heter også når det er skjult for dem.
//  40 kort blir rundt 1 200 tegn, 100 kort rundt 2 600.
//
//  Mottakeren kan ha fått en lenke noen har laget for hånd: alt vaskes av
//  normaliserLister (bare gyldige adresser), og størrelsen har et tak, også
//  etter at innholdet er pakket ut. En lenke som er kuttet på veien, gir en
//  feil i stedet for en halv liste (deflate har kontrollsum).
// ============================================================================

import { normaliserLister } from "./egne-modell.js";

const MERKE = "#liste=";
// Lengre lenker blir kuttet eller sperret i noen e-post- og meldingsapper.
export const LENKE_MAKS = 6000;
const LES_MAKS = 20000;
const UTPAKKET_MAKS = 400000;

const ODELAGT = "Lenka er ødelagt eller ikke hel. Be om å få den på nytt.";

async function gjennom(strom, bytes, maks) {
  const skriver = strom.writable.getWriter();
  // Feil i inndata meldes på lesesiden; uten catch her blir de også ufangede.
  skriver.write(bytes).catch(() => {});
  skriver.close().catch(() => {});
  const leser = strom.readable.getReader();
  const deler = [];
  let antall = 0;
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    antall += value.length;
    if (antall > maks) { leser.cancel().catch(() => {}); throw new Error("for stort"); }
    deler.push(value);
  }
  const ut = new Uint8Array(antall);
  let i = 0;
  for (const d of deler) { ut.set(d, i); i += d.length; }
  return ut;
}

const tilTekst = (bytes) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fraTekst = (t) => Uint8Array.from(atob(t.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

// Lenka til lista, eller null når den blir for lang. `side` er adressen til
// forsiden, med eller uten egen query.
export async function listeLenke(liste, side) {
  const json = JSON.stringify({ v: 1, i: liste.fra || liste.id, n: liste.navn, p: liste.poster.map((p) => [p.vis, p.navn]) });
  const url = side + MERKE + tilTekst(await gjennom(new CompressionStream("deflate"), new TextEncoder().encode(json), UTPAKKET_MAKS));
  return url.length <= LENKE_MAKS ? url : null;
}

export const erListeLenke = (hash) => String(hash || "").startsWith(MERKE);

// { liste: { navn, poster, fra } } eller { feil }.
export async function lesListeLenke(hash) {
  const kode = String(hash).slice(MERKE.length);
  if (!kode || kode.length > LES_MAKS) return { feil: ODELAGT };
  let raa = null;
  try {
    raa = JSON.parse(new TextDecoder().decode(await gjennom(new DecompressionStream("deflate"), fraTekst(kode), UTPAKKET_MAKS)));
  } catch (e) {
    return { feil: ODELAGT };
  }
  const poster = (Array.isArray(raa?.p) ? raa.p : []).map((p) => ({ vis: p?.[0], navn: p?.[1] }));
  const [l] = normaliserLister({ lister: [{ id: "delt", navn: raa?.n, fra: raa?.i, poster }] }).lister;
  if (Number(raa?.v) > 1) return { feil: "Lenka er laget med en nyere utgave av appen. Last siden på nytt og prøv igjen." };
  if (!l.poster.length) return { feil: "Det er ingen kort i lista du fikk lenke til." };
  return { liste: { navn: l.navn, poster: l.poster, fra: l.fra || null } };
}
