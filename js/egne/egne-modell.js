// ============================================================================
//  MINE LISTER — modellen (v7.60, brukerbestilling 2026-12-25)
// ----------------------------------------------------------------------------
//  Studentenes egne lister: artister, sjangre, tiår, lytteeksempler og alt
//  annet som kan stå i heftet. Ren modul uten DOM og lagring (Node-testbar).
//  Alle funksjonene gir et nytt objekt og rører ikke det de får inn.
//
//    { v: 1, lister: [ { id, navn, laget, endret, fra?,
//                        poster: [ { vis, navn, lagt } ] } ] }
//
//  `fra` (v7.61) er hvor lista kom fra: id-en til lista den er en kopi av
//  (delt med lenke), eller «time:<id>» for en lagret time. Den gjør at samme
//  lenke eller time ikke blir til to lister ved et uhell.
//
//  En post er en vis-adresse («artist:<id>», «yt:<video>»), samme format som
//  kjøreplanene og heftet, så et rettet kort også er rettet i lista. Navnet
//  lagres ved siden av: blir kortet skjult eller sjangeren omdøpt, står raden
//  igjen med det navnet studenten la inn.
//
//  Hvor dataene ligger, vet bare js/egne/egne-lager.js.
// ============================================================================

import { UTSKRIFT_TYPER, SIDER_I_HEFTET } from "../utskrift/utskrift-modell.js";
import { parseVisVerdi, byggVisVerdi } from "../felles/vis-lenke.js";

export const FORMAT = 1;
export const KOPI_TYPE = "historieappen-lister";

// Tak som ingen merker i vanlig bruk, men som holder en håndlaget eller
// ødelagt kopi fra å fylle lagringen.
export const LISTE_MAKS = 200;
export const POST_MAKS = 500;
export const NAVN_MAKS = 80;
const POSTNAVN_MAKS = 200;
const FRA_OK = /^[\w:.-]{1,120}$/;

export const tomt = () => ({ v: FORMAT, lister: [] });

const renTekst = (t, maks) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, maks);
export const normaliserNavn = (t) => renTekst(t, NAVN_MAKS);
const tid = (t) => (Number.isFinite(t) && t > 0 ? Math.trunc(t) : 0);

// Adressen slik den lagres, eller null når målet ikke kan stå i en liste.
// Modus og starttidspunkt tas bort, så samme låt og samme tiår er én post.
// Sjekker bare formen, ikke om kortet finnes: listene leses før innholdet har
// landet, og en post skal aldri forsvinne fordi noe ikke var lastet.
export function listeVis(vis) {
  const m = parseVisVerdi(vis);
  if (!m?.id || !UTSKRIFT_TYPER.has(m.hva)) return null;
  if (m.hva === "side" && !Object.hasOwn(SIDER_I_HEFTET, m.id)) return null;
  if (m.hva === "tiår" && !/^\d{4}$/.test(m.id)) return null;
  return byggVisVerdi({ hva: m.hva, id: m.id });
}

function normaliserPoster(raa) {
  const sett = new Set();
  const ut = [];
  for (const p of Array.isArray(raa) ? raa : []) {
    if (ut.length >= POST_MAKS) break;
    const vis = listeVis(p?.vis);
    if (!vis || sett.has(vis)) continue;
    sett.add(vis);
    ut.push({ vis, navn: renTekst(p.navn, POSTNAVN_MAKS), lagt: tid(p.lagt) });
  }
  return ut;
}

// Det som ligger lagret, eller en kopi, i gyldig form. Kaster aldri.
export function normaliserLister(raa) {
  const ider = new Set();
  const lister = [];
  for (const l of Array.isArray(raa?.lister) ? raa.lister : []) {
    if (lister.length >= LISTE_MAKS) break;
    const id = typeof l?.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(l.id) ? l.id : null;
    if (!id || ider.has(id)) continue;
    ider.add(id);
    const laget = tid(l.laget);
    const liste = {
      id,
      navn: normaliserNavn(l.navn) || "Uten navn",
      laget,
      endret: tid(l.endret) || laget,
      poster: normaliserPoster(l.poster),
    };
    if (typeof l.fra === "string" && FRA_OK.test(l.fra)) liste.fra = l.fra;
    lister.push(liste);
  }
  return { v: FORMAT, lister };
}

export function nyListeId() {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const finnListe = (data, id) => data.lister.find((l) => l.id === id) || null;

// Sist endret først, så lista studenten holder på med står øverst.
export const sortert = (data) =>
  [...data.lister].sort((a, b) => b.endret - a.endret || a.navn.localeCompare(b.navn, "no"));

// Listene et mål ligger i.
export function listerMed(data, vis) {
  const k = listeVis(vis);
  return k ? data.lister.filter((l) => l.poster.some((p) => p.vis === k)) : [];
}

const medListe = (data, id, endre) => ({
  ...data,
  lister: data.lister.map((l) => (l.id === id ? endre(l) : l)),
});

// Ny liste. `id` er null når taket er nådd eller navnet er tomt.
export function lagListe(data, navn, naa = Date.now()) {
  const n = normaliserNavn(navn);
  if (!n || data.lister.length >= LISTE_MAKS) return { data, id: null };
  const id = nyListeId();
  return { data: { ...data, lister: [...data.lister, { id, navn: n, laget: naa, endret: naa, poster: [] }] }, id };
}

// En hel liste på én gang (delt med lenke, eller en time). `id` er null når
// taket er nådd.
export function leggInnListe(data, { navn, poster, fra = null }, naa = Date.now()) {
  if (data.lister.length >= LISTE_MAKS) return { data, id: null };
  const id = nyListeId();
  const [liste] = normaliserLister({ lister: [{
    id, navn, fra, laget: naa, endret: naa, poster: poster.map((p) => ({ ...p, lagt: naa })),
  }] }).lister;
  return { data: { ...data, lister: [...data.lister, liste] }, id };
}

// Lista som kommer fra `kilde`, eller som er den: den man alt har.
export const finnFra = (data, kilde) =>
  (kilde && data.lister.find((l) => l.id === kilde || l.fra === kilde)) || null;

export function giNavn(data, id, navn, naa = Date.now()) {
  const n = normaliserNavn(navn);
  return n ? medListe(data, id, (l) => ({ ...l, navn: n, endret: naa })) : data;
}

export const slettListe = (data, id) => ({ ...data, lister: data.lister.filter((l) => l.id !== id) });

// status: «lagt», «fantes», «full», «mangler» (lista er borte) eller
// «ugyldig» (målet kan ikke stå i en liste). `plass` setter posten inn der
// den sto (Angre); ellers havner den sist.
export function leggTil(data, id, { vis, navn = "" }, { naa = Date.now(), plass = null } = {}) {
  const k = listeVis(vis);
  const l = finnListe(data, id);
  if (!k) return { data, status: "ugyldig" };
  if (!l) return { data, status: "mangler" };
  if (l.poster.some((p) => p.vis === k)) return { data, status: "fantes" };
  if (l.poster.length >= POST_MAKS) return { data, status: "full" };
  const poster = [...l.poster];
  poster.splice(plass ?? poster.length, 0, { vis: k, navn: renTekst(navn, POSTNAVN_MAKS), lagt: naa });
  return { data: medListe(data, id, (x) => ({ ...x, endret: naa, poster })), status: "lagt" };
}

export function fjern(data, id, vis, naa = Date.now()) {
  const k = listeVis(vis);
  if (!finnListe(data, id)?.poster.some((p) => p.vis === k)) return data;
  return medListe(data, id, (l) => ({ ...l, endret: naa, poster: l.poster.filter((p) => p.vis !== k) }));
}

// Flytter posten til en ny plass (0 er øverst). Peker på adressen, ikke på
// nummeret: en annen fane kan ha endret lista siden den ble tegnet.
export function flytt(data, id, vis, til, naa = Date.now()) {
  const l = finnListe(data, id);
  const fra = l ? l.poster.findIndex((p) => p.vis === listeVis(vis)) : -1;
  if (fra === -1 || !Number.isInteger(til)) return data;
  const maal = Math.min(l.poster.length - 1, Math.max(0, til));
  if (maal === fra) return data;
  const poster = [...l.poster];
  poster.splice(maal, 0, ...poster.splice(fra, 1));
  return medListe(data, id, (x) => ({ ...x, endret: naa, poster }));
}

// «3 kort og 1 lytteeksempel»
export function tallTekst(liste) {
  const lytt = liste.poster.filter((p) => p.vis.startsWith("yt:")).length;
  const kort = liste.poster.length - lytt;
  const deler = [];
  if (kort) deler.push(`${kort} kort`);
  if (lytt) deler.push(`${lytt} ${lytt === 1 ? "lytteeksempel" : "lytteeksempler"}`);
  return deler.join(" og ") || "Tom";
}

// ----------------------------------------------------------------------------
//  Kopien (fil)
// ----------------------------------------------------------------------------

export const kopiTekst = (data, naa = Date.now()) =>
  JSON.stringify({ type: KOPI_TYPE, v: FORMAT, laget: new Date(naa).toISOString(), lister: data.lister }, null, 1);

// `navn` gir en kopi av én liste filnavn etter lista.
export const kopiFilnavn = (naa = Date.now(), navn = "mine-lister") => {
  const d = new Date(naa);
  const to = (n) => String(n).padStart(2, "0");
  const trygt = navn.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "liste";
  return `${trygt}-${d.getFullYear()}-${to(d.getMonth() + 1)}-${to(d.getDate())}.json`;
};

// { data } eller { feil } med teksten studenten får.
export function lesKopi(tekst) {
  let raa = null;
  try { raa = JSON.parse(tekst); } catch (e) { /* ikke JSON: samme melding som en fremmed fil */ }
  if (raa?.type !== KOPI_TYPE) return { feil: "Dette er ikke en kopi av listene dine. Velg fila du lastet ned med «Ta kopi»." };
  if (Number(raa.v) > FORMAT) return { feil: "Kopien er laget med en nyere utgave av appen. Last siden på nytt og prøv igjen." };
  const data = normaliserLister(raa);
  return data.lister.length ? { data } : { feil: "Det er ingen lister i denne kopien." };
}

// Fletter en kopi inn i det som ligger her. Ingen lister slettes. Finnes lista
// fra før, beholdes den som er endret sist.
export function flett(data, kopi) {
  const lister = [...data.lister];
  let nye = 0, oppdatert = 0, utenPlass = 0;
  for (const k of kopi.lister) {
    const i = lister.findIndex((l) => l.id === k.id);
    if (i === -1) {
      if (lister.length >= LISTE_MAKS) { utenPlass++; continue; }
      lister.push(k);
      nye++;
    } else if (k.endret > lister[i].endret) {
      lister[i] = k;
      oppdatert++;
    }
  }
  return { data: { ...data, lister }, nye, oppdatert, utenPlass };
}
