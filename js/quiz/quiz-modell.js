// ============================================================================
//  QUIZ — formatet, kontrollen og eksporten (v7.65)
// ----------------------------------------------------------------------------
//  Én quiz kan brukes i alle formene: Razzia, solo og duell. Fila er Razzias
//  eget format (gameMode, subject, questions) med et ekstra felt, historieapp,
//  som Razzia hopper over:
//
//    quizen:     { format: 1, sted: "swing", sjanger: "Swing", niva: "…" }
//    spørsmålet: { kort: "artist:<id>", godta: "annen skrivemåte; …", enhet }
//
//  sted er sjangerens faste id i treet, «meta:Jazz» for en metasjanger, eller
//  «blandet». Den går foran navnet, så quizene følger med når en sjanger bytter
//  navn. Filer uten sted og navn (de som alt lå i Razzia) får stedet valgt ved
//  importen.
//
//  I appen er et spørsmål det samme objektet, med kort, godta og enhet rett på
//  spørsmålet, og med id, sjekket og kontroll i tillegg. Dokumentet i samlingen
//  quizer er { tittel, sted, sjangernavn, niva, apen, brukt, laget, oppdatert,
//  sporsmal }. Oversikten (quizer/oversikt) har ett kort innslag per quiz, så
//  lista kan vises uten å lese spørsmålene.
//
//  Ren modul (Node-testbar). Lesing og lagring: quiz-lager.js.
// ============================================================================

export const FORMAT = 1;
export const BLANDET = "blandet";
export const META_PREFIKS = "meta:";
export const OVERSIKT_ID = "oversikt";
export const SVAR_MIN = 2;
export const SVAR_MAKS = 4;
export const SPM_MAKS = 100;
export const TITTEL_MAKS = 120;
export const STANDARD_TID = 20;
export const STANDARD_PAUSE = 5;
// Lengdene som får plass på en mobil uten å rulle.
export const SPM_ORD = 25;
export const SVAR_TEGN = 60;
export const SKRIV_ORD = 5;
export const NIVAANAVN = { grunnleggende: "Grunnleggende", middels: "Middels", krevende: "Krevende" };

const tekst = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const erObjekt = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const erTall = (v) => v !== null && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v));
const ord = (s) => tekst(s).split(" ").filter(Boolean).length;

// Sammenligning av tekster: små bokstaver, uten tegn og aksenter.
export const nokkel = (s) => String(s ?? "").toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function nyQuizId(naa = Date.now(), tilfeldig = Math.random) {
  const r = Array.from({ length: 4 }, () => Math.floor(tilfeldig() * 36).toString(36)).join("");
  return `q${Math.floor(naa).toString(36)}${r}`;
}
export const erQuizId = (id) => /^q[a-z0-9]{5,24}$/.test(String(id || ""));

// ----------------------------------------------------------------------------
//  Lese filer og tekst
// ----------------------------------------------------------------------------

// Finner JSON-en i teksten: hele teksten, innholdet i ```-blokka, eller det
// som står mellom den første og den siste klammen. null når ingenting passer.
export function finnJson(t) {
  const s = String(t ?? "").replace(/^\uFEFF/, "").trim();
  const blokk = /```(?:json)?\s*([\s\S]*?)```/i.exec(s)?.[1];
  const mellom = (a, b) => { const i = s.indexOf(a), j = s.lastIndexOf(b); return i >= 0 && j > i ? s.slice(i, j + 1) : null; };
  const klammer = s.indexOf("[") >= 0 && (s.indexOf("{") < 0 || s.indexOf("[") < s.indexOf("{"))
    ? [mellom("[", "]"), mellom("{", "}")] : [mellom("{", "}"), mellom("[", "]")];
  for (const k of [s, blokk, ...klammer]) {
    if (!k) continue;
    try { return JSON.parse(k); } catch { /* prøv neste */ }
  }
  return null;
}

// Quizene i det som er lest: én quiz, { quizer: [ … ] } eller en liste.
export function finnQuizer(raa) {
  if (Array.isArray(raa)) return raa.filter((q) => erObjekt(q) && Array.isArray(q.questions));
  if (!erObjekt(raa)) return [];
  if (Array.isArray(raa.quizer)) return finnQuizer(raa.quizer);
  return Array.isArray(raa.questions) ? [raa] : [];
}

const MEDIETYPER = new Set(["image", "audio", "video"]);
function lesMedia(q) {
  const m = erObjekt(q.media) ? q.media : null;
  const url = tekst(m?.url || q.image || q.audio || q.video);
  if (!url) return null;
  const type = MEDIETYPER.has(m?.type) ? m.type : q.audio ? "audio" : q.video ? "video"
    : /\.(mp3|ogg|wav|m4a)$/i.test(url) ? "audio" : /youtu\.?be|\.(mp4|webm)$/i.test(url) ? "video" : "image";
  return { type, url };
}
// Det læreren skriver i skjemaet: en nettadresse, eller navnet på en fil på
// maskinen. Filnavnet får Razzias mappe foran, så fila også virker der.
export function mediaFra(verdi) {
  const v = tekst(verdi);
  if (!v) return null;
  return lesMedia({ media: { url: /^(https?:\/\/|\/)/i.test(v) ? v : `/media/${v}` } });
}
// Medier som bare finnes på maskinen der Razzia kjører.
export const erLokalMedie = (m) => !!m && !/^https?:\/\//i.test(m.url);

function lesSporsmal(raa, nr) {
  const q = erObjekt(raa) ? raa : {};
  const h = erObjekt(q.historieapp) ? q.historieapp : {};
  const fasit = (Array.isArray(q.solutions) ? q.solutions : [q.solutions ?? q.solution]).filter(erTall).map(Number);
  const type = ["single", "multi", "estimation"].includes(q.type) ? q.type : fasit.length > 1 ? "multi" : "single";
  const ut = {
    id: /^[a-z0-9]{1,12}$/.test(String(h.id || "")) ? String(h.id) : `s${nr}`,
    type,
    question: tekst(q.question),
    answers: type === "estimation" ? [] : (Array.isArray(q.answers) ? q.answers : []).map(tekst),
    solutions: fasit,
    cooldown: erTall(q.cooldown) ? Math.max(3, Math.round(Number(q.cooldown))) : STANDARD_PAUSE,
    time: erTall(q.time) && (Number(q.time) === -1 || Number(q.time) >= 1) ? Math.round(Number(q.time)) : STANDARD_TID,
    note: String(q.note ?? "").trim(),
  };
  const media = lesMedia(q);
  if (media) ut.media = media;
  if (tekst(q.category)) ut.category = tekst(q.category);
  if (erTall(q.maxPoints ?? null)) ut.maxPoints = Math.max(0, Math.round(Number(q.maxPoints)));
  if (erTall(q.penalty ?? null) && Number(q.penalty) > 0) ut.penalty = Math.round(Number(q.penalty));
  const o = erObjekt(q.options) ? q.options : {};
  if (type === "multi") ut.options = { scoringMode: ["strict", "balanced", "lenient"].includes(o.scoringMode) ? o.scoringMode : "balanced" };
  if (type === "estimation") {
    const n = (v, reserve) => (erTall(v ?? null) ? Number(v) : reserve);
    ut.options = {
      inputMode: o.inputMode === "input" ? "input" : "slider",
      min: n(o.min, null), max: n(o.max, null),
      step: n(o.step, 1) > 0 ? n(o.step, 1) : 1, margin: Math.max(0, n(o.margin, 0)),
    };
  }
  for (const [felt, verdi] of [["kort", h.kort ?? q.kort], ["godta", h.godta ?? q.godta], ["enhet", h.enhet ?? q.enhet]]) {
    if (tekst(verdi)) ut[felt] = tekst(verdi);
  }
  return ut;
}

// Én quiz fra en fil → quizen slik appen bruker den. Kaster aldri: det som er
// galt, finner kontroller(). `kopi`: true når den kommer fra appens egen
// sikkerhetskopi. Ellers følger ingen avhuking med, for fila kan være ny.
export function lesQuiz(raa, { kopi = false } = {}) {
  const h = erObjekt(raa?.historieapp) ? raa.historieapp : {};
  const sporsmal = (Array.isArray(raa?.questions) ? raa.questions : []).map((q, i) => lesSporsmal(q, i + 1));
  const sett = new Set();
  sporsmal.forEach((q, i) => { while (sett.has(q.id)) q.id = `s${i + 1}x${sett.size}`; sett.add(q.id); });
  const ut = {
    tittel: tekst(raa?.subject ?? raa?.title).slice(0, TITTEL_MAKS),
    sted: tekst(h.sted), sjangernavn: tekst(h.sjanger), niva: tekst(h.niva),
    apen: false, brukt: "", laget: "", sporsmal,
    undersokelse: raa?.gameMode === "survey",
  };
  if (kopi) {
    if (erQuizId(h.id)) ut.id = h.id;
    ut.apen = h.apen === true;
    ut.brukt = tekst(h.brukt);
    ut.laget = tekst(h.laget);
    sporsmal.forEach((q, i) => {
      const hq = raa.questions[i]?.historieapp || {};
      if (hq.sjekket === true) q.sjekket = true;
      if (erObjekt(hq.treff)) q.treff = { riktig: Number(hq.treff.riktig) || 0, svar: Number(hq.treff.svar) || 0 };
    });
  }
  return ut;
}

// ----------------------------------------------------------------------------
//  Stedet i treet. `tre`: { noder: [{ id, l, f, g }], metaer: [navn] }
// ----------------------------------------------------------------------------

export const erMetaSted = (sted) => String(sted || "").startsWith(META_PREFIKS);

export function finnesSted(sted, tre) {
  if (sted === BLANDET) return true;
  if (erMetaSted(sted)) return tre.metaer.includes(sted.slice(META_PREFIKS.length));
  return tre.noder.some((n) => n.id === sted);
}

// Stedet fra fila: id-en først, så navnet. "" når ingen av dem finnes.
export function finnSted({ sted, sjangernavn }, tre) {
  if (sted && finnesSted(sted, tre)) return sted;
  const n = nokkel(sjangernavn);
  if (!n) return "";
  if (/^blandet?$|^blanda$/.test(n)) return BLANDET;
  const node = tre.noder.find((x) => nokkel(x.l) === n || nokkel(x.f) === n);
  if (node) return node.id;
  const meta = tre.metaer.find((m) => nokkel(m) === n);
  return meta ? META_PREFIKS + meta : "";
}

export function stedNavn(sted, tre, reserve = "") {
  if (sted === BLANDET) return "Blandet";
  if (erMetaSted(sted)) return `Hele ${sted.slice(META_PREFIKS.length)}`;
  const n = tre.noder.find((x) => x.id === sted);
  return n ? n.f || n.l : reserve;
}

// ----------------------------------------------------------------------------
//  Kontrollen
// ----------------------------------------------------------------------------

export const erSantUsant = (q) => q.answers.length === 2 && ["sant", "usant"].every((x) => q.answers.some((a) => nokkel(a) === x));
export const riktigeSvar = (q) => (q.type === "estimation" ? [`${q.solutions[0] ?? ""}${q.enhet ? ` ${q.enhet}` : ""}`.trim()] : q.solutions.map((i) => q.answers[i]).filter(Boolean));
const AV_DISSE = /\b(av|blant) (disse|følgende|alternativene)\b/i;

// Kan studenten svare uten å se alternativene, og kan svaret skrives?
export const kanSkjules = (q) => !AV_DISSE.test(q.question) && q.type !== "multi";
export const kanSkrives = (q) => q.type === "estimation"
  || (q.type === "single" && kanSkjules(q) && !erSantUsant(q) && ord(riktigeSvar(q)[0]) <= SKRIV_ORD);
// Solo og duell viser bare medier som ligger på nett, og av videoer bare YouTube.
export const kanSolo = (q) => !erLokalMedie(q.media) && (q.media?.type !== "video" || /youtu\.?be/i.test(q.media.url));
// I duellen går tiden likt for begge, så lyd og video er ikke med.
export const kanDuell = (q) => kanSolo(q) && (!q.media || q.media.type === "image");

export function feilI(q) {
  const ut = [];
  if (!q.question) ut.push("mangler spørsmål");
  if (q.type === "estimation") {
    const { min, max } = q.options, s = q.solutions[0];
    if (!q.solutions.length) ut.push("mangler fasit");
    if (min === null || max === null || !(min < max)) ut.push("mangler minste og største tall");
    else if (q.solutions.length && (s < min || s > max)) ut.push(`fasiten ${s} ligger utenfor ${min} til ${max}`);
    return ut;
  }
  if (q.answers.some((a) => !a)) ut.push("har et tomt svar");
  if (q.answers.length < SVAR_MIN) ut.push("har for få svar");
  if (q.answers.length > SVAR_MAKS) ut.push(`har flere enn ${SVAR_MAKS} svar`);
  if (!q.solutions.length) ut.push("mangler fasit");
  else if (q.solutions.some((i) => !Number.isInteger(i) || i < 0 || i >= q.answers.length)) ut.push("har en fasit som ikke peker på et av svarene");
  else if (q.type === "single" && q.solutions.length > 1) ut.push("har flere riktige svar, men er merket med ett");
  return ut;
}

// Spørsmålene studentene får i solo og duell. alle: også de usjekkede, når
// læreren prøver quizen.
export const soloSporsmal = (quiz, { alle = false } = {}) => quiz.sporsmal.filter((q) => kanSolo(q) && (alle || q.sjekket) && !feilI(q).length);

export function advarslerI(q, { kortFinnes = null, finnesFra = null } = {}) {
  const ut = [];
  if (ord(q.question) > SPM_ORD) ut.push(`har over ${SPM_ORD} ord`);
  if (q.answers.some((a) => a.length > SVAR_TEGN)) ut.push("har et langt svar");
  if (new Set(q.answers.map(nokkel)).size < q.answers.length) ut.push("har to like svar");
  if (!q.note) ut.push("mangler forklaring");
  if (q.kort && kortFinnes && !kortFinnes(q.kort)) ut.push("peker på et kort som ikke finnes");
  const fra = finnesFra?.get(nokkel(q.question));
  if (fra) ut.push(`finnes alt i «${fra}»`);
  if (erLokalMedie(q.media)) ut.push("bruker en fil som ikke ligger på nett");
  if (!kanSkjules(q) && q.type !== "multi") ut.push("kan ikke besvares uten å se alternativene");
  return ut;
}

// Røper lengden svaret? Bare spørsmål med tre eller fire svar teller.
export function lengdenRoper(sporsmal) {
  const med = sporsmal.filter((q) => q.type === "single" && q.answers.length > 2 && q.solutions.length === 1);
  const lengst = med.filter((q) => q.answers.every((a, i) => i === q.solutions[0] || a.length < (q.answers[q.solutions[0]] || "").length));
  return med.length >= 5 && lengst.length / med.length >= 0.7;
}

// { feil, advarsler }: [{ nr, tekst }], der nr er 0 for hele quizen.
export function kontroller(quiz, ctx = {}) {
  const feil = [], advarsler = [];
  if (quiz.undersokelse) feil.push({ nr: 0, tekst: "Dette er en undersøkelse, ikke en quiz." });
  if (!quiz.tittel) feil.push({ nr: 0, tekst: "Quizen mangler tittel." });
  if (!quiz.sporsmal.length) feil.push({ nr: 0, tekst: "Quizen har ingen spørsmål." });
  if (quiz.sporsmal.length > SPM_MAKS) feil.push({ nr: 0, tekst: `Quizen har flere enn ${SPM_MAKS} spørsmål.` });
  const sett = new Map();
  quiz.sporsmal.forEach((q, i) => {
    const nr = i + 1;
    for (const t of feilI(q)) feil.push({ nr, tekst: `Spørsmål ${nr} ${t}.` });
    for (const t of advarslerI(q, ctx)) advarsler.push({ nr, tekst: `Spørsmål ${nr} ${t}.` });
    const n = nokkel(q.question);
    if (n && sett.has(n)) advarsler.push({ nr, tekst: `Spørsmål ${nr} er likt spørsmål ${sett.get(n)}.` });
    else if (n) sett.set(n, nr);
  });
  if (lengdenRoper(quiz.sporsmal)) advarsler.push({ nr: 0, tekst: "Det riktige svaret er nesten alltid lengst." });
  return { feil, advarsler };
}

// ----------------------------------------------------------------------------
//  Status, oversikt og gruppering
// ----------------------------------------------------------------------------

export const antallSjekket = (quiz) => quiz.sporsmal.filter((q) => q.sjekket).length;
export const erKlar = (p) => p.antall > 0 && p.sjekket >= p.antall;

// Det korte innslaget i quizer/oversikt.
export const oversiktPost = (quiz) => ({
  tittel: quiz.tittel, sted: quiz.sted || "", sjangernavn: quiz.sjangernavn || "", niva: quiz.niva || "",
  antall: quiz.sporsmal.length, sjekket: antallSjekket(quiz),
  solo: quiz.sporsmal.filter(kanSolo).length,
  apen: quiz.apen === true, brukt: quiz.brukt || "", laget: quiz.laget || "", oppdatert: quiz.oppdatert || "",
});

// Innslaget i content/apneQuizer, lista studentene ser (apne-quizer.js).
export const apenPost = (quiz) => ({
  tittel: quiz.tittel, sted: quiz.sted || "", sjangernavn: quiz.sjangernavn || "", niva: quiz.niva || "", antall: soloSporsmal(quiz).length,
});

// Quizene læreren brukte sist, og som er klare, men ikke åpnet: { dato, poster }.
export function sistBruktStengt(poster) {
  const dato = poster.reduce((d, p) => (p.brukt > d ? p.brukt : d), "");
  return { dato, poster: dato ? poster.filter((p) => p.brukt === dato && erKlar(p) && !p.apen) : [] };
}

// Oversikten fra databasen → [{ id, …post }], sortert på tittelen.
export function lesOversikt(data) {
  return Object.entries(erObjekt(data?.quizer) ? data.quizer : {})
    .filter(([id, p]) => erQuizId(id) && erObjekt(p))
    .map(([id, p]) => ({
      id, tittel: tekst(p.tittel) || "(uten navn)", sted: tekst(p.sted), sjangernavn: tekst(p.sjangernavn), niva: tekst(p.niva),
      antall: Number(p.antall) || 0, sjekket: Number(p.sjekket) || 0, solo: Number(p.solo) || 0,
      apen: p.apen === true, brukt: tekst(p.brukt), laget: tekst(p.laget), oppdatert: tekst(p.oppdatert),
    }))
    .sort((a, b) => a.tittel.localeCompare(b.tittel, "no", { numeric: true }) || a.id.localeCompare(b.id));
}

export const FILTRE = [
  ["alle", "Alle"], ["uten", "Uten quiz"], ["usjekket", "Ikke sjekket"], ["klare", "Klare"], ["ubrukt", "Ikke brukt"], ["apne", "Åpne"],
];
const PASSER = {
  alle: () => true, uten: () => false,
  usjekket: (p) => !erKlar(p), klare: erKlar, ubrukt: (p) => erKlar(p) && !p.brukt, apne: (p) => p.apen,
};

// Lista slik den vises: [{ navn, meta, rader: [{ sted, navn, quizer }] }].
// Blandede quizer står øverst og «Uten sjanger» nederst. Uten filter og søk har
// hver sjanger i treet en rad, også når den mangler quiz. `treff`: id-ene som
// passer søket, eller null uten søk.
export function grupper(poster, tre, { filter = "alle", treff = null } = {}) {
  const passer = PASSER[filter] || PASSER.alle;
  const med = poster.filter((p) => passer(p) && (!treff || treff.has(p.id)));
  const paa = (sted) => med.filter((p) => p.sted === sted);
  const har = new Set(poster.map((p) => p.sted));
  const alleRader = filter === "alle" && !treff;
  const vis = (r) => r.quizer.length || (r.alltid && alleRader) || (filter === "uten" && !har.has(r.sted) && r.alltid);
  const ut = [];
  const legg = (navn, meta, rader) => { const r = rader.filter(vis); if (r.length) ut.push({ navn, meta, rader: r }); };
  legg("Blandede", null, [{ sted: BLANDET, navn: "Blandet", quizer: paa(BLANDET) }]);
  for (const m of tre.metaer) {
    legg(m, m, [
      { sted: META_PREFIKS + m, navn: `Hele ${m}`, quizer: paa(META_PREFIKS + m) },
      ...tre.noder.filter((n) => n.g === m).map((n) => ({ sted: n.id, navn: n.f || n.l, quizer: paa(n.id), alltid: true })),
    ]);
  }
  const rotter = tre.noder.filter((n) => !n.g).map((n) => ({ sted: n.id, navn: n.f || n.l, quizer: paa(n.id) }));
  legg("Røtter", null, rotter);
  const borte = med.filter((p) => !finnesSted(p.sted, tre));
  legg("Uten sjanger", null, [{ sted: "", navn: "Uten sjanger", quizer: borte }]);
  return ut;
}

// Sjangrene (ikke metasjangrene) som ikke har noen quiz.
export const utenQuiz = (poster, tre) => { const har = new Set(poster.map((p) => p.sted)); return tre.noder.filter((n) => n.g && !har.has(n.id)); };

// ----------------------------------------------------------------------------
//  Til databasen og til filer
// ----------------------------------------------------------------------------

export function tilDok(quiz) {
  return {
    tittel: quiz.tittel.slice(0, TITTEL_MAKS), sted: quiz.sted || "", sjangernavn: quiz.sjangernavn || "", niva: quiz.niva || "",
    apen: quiz.apen === true, brukt: quiz.brukt || "", laget: quiz.laget || "", oppdatert: quiz.oppdatert || "",
    sporsmal: quiz.sporsmal.map((q) => JSON.parse(JSON.stringify(q))),
  };
}

export function fraDok(id, d) {
  if (!erObjekt(d) || !Array.isArray(d.sporsmal)) return null;
  return {
    id, tittel: tekst(d.tittel), sted: tekst(d.sted), sjangernavn: tekst(d.sjangernavn), niva: tekst(d.niva),
    apen: d.apen === true, brukt: tekst(d.brukt), laget: tekst(d.laget), oppdatert: tekst(d.oppdatert),
    sporsmal: d.sporsmal.filter(erObjekt).map((q) => ({ ...q, answers: Array.isArray(q.answers) ? q.answers : [], solutions: Array.isArray(q.solutions) ? q.solutions : [] })),
  };
}

const EGNE_FELT = ["id", "kort", "godta", "enhet", "sjekket", "kontroll", "treff"];
const razziaDel = (q) => Object.fromEntries(Object.entries(q).filter(([k]) => !EGNE_FELT.includes(k)));

export function stokk(liste, tilfeldig = Math.random) {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(tilfeldig() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Svarene i ny rekkefølge, med fasiten flyttet etter. Sant/usant står stille.
export function stokkSvar(q, tilfeldig = Math.random) {
  if (q.type === "estimation" || erSantUsant(q)) return q;
  const rekke = stokk(q.answers.map((_, i) => i), tilfeldig);
  return { ...q, answers: rekke.map((i) => q.answers[i]), solutions: q.solutions.map((i) => rekke.indexOf(i)).sort((a, b) => a - b) };
}

const egneFelt = (q) => Object.fromEntries(["kort", "godta", "enhet"].filter((k) => q[k]).map((k) => [k, q[k]]));

// Fila til Razzia: samme format, svarene stokket.
export function tilRazzia(quiz, { sjanger = "", tilfeldig = Math.random } = {}) {
  return {
    gameMode: "quiz", subject: quiz.tittel,
    historieapp: { format: FORMAT, sted: quiz.sted || "", sjanger: sjanger || quiz.sjangernavn || "", niva: quiz.niva || "" },
    questions: quiz.sporsmal.map((q) => {
      const ut = razziaDel(stokkSvar(q, tilfeldig)), h = egneFelt(q);
      if (!ut.note) delete ut.note;
      return Object.keys(h).length ? { ...ut, historieapp: h } : ut;
    }),
  };
}

// Quizen i sikkerhetskopien: alt følger med, og ingenting stokkes.
export function tilKopi(quiz) {
  return {
    gameMode: "quiz", subject: quiz.tittel,
    historieapp: { format: FORMAT, id: quiz.id, sted: quiz.sted || "", sjanger: quiz.sjangernavn || "", niva: quiz.niva || "", apen: quiz.apen === true, brukt: quiz.brukt || "", laget: quiz.laget || "" },
    questions: quiz.sporsmal.map((q) => ({
      ...razziaDel(q),
      historieapp: { id: q.id, ...egneFelt(q), ...(q.sjekket ? { sjekket: true } : {}), ...(q.treff ? { treff: q.treff } : {}) },
    })),
  };
}

export function filnavn(quiz, sjanger = "") {
  const del = (s) => nokkel(String(s).replace(/ø/gi, "o").replace(/å/gi, "a").replace(/æ/gi, "ae")).replace(/ /g, "-").slice(0, 40);
  return `${[del(sjanger), del(quiz.tittel)].filter(Boolean).join("--") || "quiz"}.json`;
}
