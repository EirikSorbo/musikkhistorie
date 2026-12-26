// ============================================================================
//  QUIZENE NÅR NOE GÅR GALT (v7.72), i emulatoren
// ----------------------------------------------------------------------------
//  Vinduet lukkes mens rommet lages, knapper trykkes dobbelt, nettet blir borte,
//  den andre går først, navn og tekster med HTML i, og lange ord på en mobil.
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, skrivDok, rydd, INNHOLD, byggTestpakke } from "./frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";
import { FIL, EB, spm, leggQuiz } from "./quiz-frø.mjs";
import { rtdb, klargjorSpill, mobil } from "./spillrom.mjs";
import { apenPost } from "../../js/quiz/quiz-modell.js";
import { duellSporsmal, nyDuell } from "../../js/quiz/duell-modell.js";

const V = "#modal-quiz-spill", S = "#modal-solo";
const RASK = { ...FIL, subject: "Rask", questions: FIL.questions.map((q) => ({ ...q, cooldown: 3 })) };
const svar = (m, tekst) => m.locator("[data-qm-svar]", { hasText: tekst });

test.beforeEach(async () => { await såFrø(); await klargjorSpill(); });
test.afterAll(async () => { await rydd(); });

// Nettet til spilldatabasen kan stenges og åpnes for én side: const nett = await
// nettbryter(sideEllerKontekst), så nett(side, false).
async function nettbryter(maal) {
  let av = false;
  await maal.route(/:90\d\d\/\.lp/, (r) => (av ? r.abort() : r.continue()));
  await maal.addInitScript(() => {
    const W = window.WebSocket, aapne = new Set();
    const stengt = () => sessionStorage.getItem("nett-av") === "1";
    window.WebSocket = class extends W {
      constructor(url, p) { super(stengt() && /:90\d\d\//.test(url) ? "ws://127.0.0.1:1/" : url, p); if (/:90\d\d\//.test(url)) aapne.add(this); }
    };
    window.__nett = (paa) => { sessionStorage.setItem("nett-av", paa ? "0" : "1"); if (paa) window.dispatchEvent(new Event("online")); else { aapne.forEach((s) => s.close()); aapne.clear(); } };
  });
  return async (side, paa) => { av = !paa; await side.evaluate((x) => window.__nett(x), paa); };
}

async function apneSpillet(page, id = "qrask111", fil = RASK) {
  await leggQuiz(id, fil, { sjekket: true });
  await loggInnSomLaerer(page);
  await page.locator("#btn-t-inn-quizer").click();
  await page.locator(`[data-qz-apne="${id}"]`).click();
  await page.locator('#modal-quiz [data-qk="spill"]').click();
  await expect(page.locator(V)).toHaveClass(/open/);
}
async function lagRom(page) {
  await page.locator(`${V} [data-qp="start"]`).click();
  await expect(page.locator(".qp-kode")).toBeVisible();
  return (await page.locator(".qp-kode").textContent()).replace(/\s/g, "");
}

test("vinduet lukkes mens rommet lages: ikke noe spill blir liggende igjen", async ({ page }) => {
  const feil = await forbered(page, { rolle: null });
  const nett = await nettbryter(page);
  await leggQuiz("qandre111", { ...RASK, subject: "Den andre" }, { sjekket: true });
  await apneSpillet(page);
  // Lukket med en gang, mens alt går som det skal.
  await page.evaluate((v) => { document.querySelector(`${v} [data-qp="start"]`).click(); document.querySelector(`${v} .modal-close`).click(); }, V);
  await expect(page.locator(V)).not.toHaveClass(/open/);
  await page.waitForTimeout(2000);
  expect(await rtdb("spill")).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem("pensum-quiz-spill"))).toBeNull();
  await page.locator('#modal-quiz [data-qk="spill"]').click();
  await expect(page.locator("#qp-oppsett")).toBeVisible();
  // Uten nett.
  await nett(page, false);
  await page.locator(`${V} [data-qp="start"]`).click();
  await expect(page.locator(".qp-status")).toHaveText("Lager rommet …");
  await page.locator(`${V} .modal-close`).click();
  await expect(page.locator(V)).not.toHaveClass(/open/);
  await page.waitForTimeout(9000);
  await nett(page, true);
  expect(await rtdb("spill")).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem("pensum-quiz-spill"))).toBeNull();
  await expect(page.locator(".modal-melding")).toHaveCount(0);
  // Den neste quizen får sitt eget oppsett.
  await page.locator("#modal-quiz .modal-close").click();
  await page.locator('[data-qz-apne="qandre111"]').click();
  await page.locator('#modal-quiz [data-qk="spill"]').click();
  await expect(page.locator(`${V} h2`)).toHaveText("Den andre");
  await expect(page.locator("#qp-oppsett")).toBeVisible();
  await lagRom(page);
  // Det Chrome selv skriver når forbindelsen er stengt, er ikke appens feil.
  expect(appFeil(feil).filter((f) => !/WebSocket|unload is not allowed/.test(f))).toEqual([]);
});

test("startet to ganger gir ett rom, og dobbeltklikk hopper ikke over noe", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await forbered(page, { rolle: null });
  await apneSpillet(page);
  await page.evaluate(() => { const f = document.getElementById("qp-oppsett"); f.requestSubmit(); f.requestSubmit(); });
  await expect(page.locator(".qp-kode")).toBeVisible();
  await page.waitForTimeout(1200);
  expect(Object.keys(await rtdb("spill"))).toHaveLength(1);
  const kode = (await page.locator(".qp-kode").textContent()).replace(/\s/g, "");
  expect(Object.keys(await rtdb("spill"))).toEqual([kode]);
  const kari = await mobil(browser, kode, "Kari");
  await expect(page.locator(".qp-med h3")).toHaveText("1 er med");
  await page.locator(`${V} [data-qp="neste"]`).dblclick();
  await expect(kari.locator("[data-qm-svar]")).toHaveCount(4);
  expect(await page.locator("#qp-kropp").getAttribute("data-fase")).toBe("spm");
  await svar(kari, "Muddy").click();
  await expect(page.locator(".qp-svar .rett")).toBeVisible();
  await page.locator(`${V} [data-qp="neste"]`).dblclick();
  await expect(kari.locator(".qm-topp")).toContainText("Spørsmål 2 av 3");
  await page.waitForTimeout(500);
  expect(await page.locator("#qp-kropp").getAttribute("data-fase")).toBe("spm");
});

test("mobilen lastes på nytt uten nett: samme spiller og samme poeng når den kommer tilbake", async ({ page, browser }) => {
  test.setTimeout(75_000);
  await forbered(page, { rolle: null });
  await apneSpillet(page);
  const kode = await lagRom(page);
  const c = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true });
  const nett = await nettbryter(c);
  const kari = await mobil(browser, kode, "Kari", { kontekst: c }), ola = await mobil(browser, kode, "Ola");
  await expect(page.locator(".qp-med h3")).toHaveText("2 er med");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await svar(kari, "Muddy").click();
  await expect(kari.locator(".qm-stor")).toHaveText("Svaret er sendt");
  await nett(kari, false);
  await expect(kari.locator("#quiz-nett")).toBeVisible();
  await kari.reload();
  await expect(kari.locator(".qm-feil")).toContainText("Får ikke kontakt", { timeout: 15_000 });
  await nett(kari, true);
  await kari.locator("#qm-bli .btn").click();
  await expect(kari.locator(".qm-stor")).toHaveText("Svaret er sendt");
  expect(Object.values(await rtdb(`spill/${kode}/spillere`)).map((s) => s.n).sort()).toEqual(["Kari", "Ola"]);
  await svar(ola, "Galt en").click();
  await expect(kari.locator(".qm-dom")).toHaveText("Riktig");
  await expect(page.locator(".qp-stilling li")).toHaveCount(2);
});

test("læreren mister nettet midt i et spørsmål: svarene kommer med når det er tilbake", async ({ page, browser }) => {
  test.setTimeout(75_000);
  await forbered(page, { rolle: null });
  const nett = await nettbryter(page);
  await apneSpillet(page);
  const kode = await lagRom(page);
  const kari = await mobil(browser, kode, "Kari"), ola = await mobil(browser, kode, "Ola");
  await expect(page.locator(".qp-med h3")).toHaveText("2 er med");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(kari.locator("[data-qm-svar]")).toHaveCount(4);
  await nett(page, false);
  await expect(page.locator(".qp-status")).toContainText("Mistet nettet");
  await svar(kari, "Muddy").click();
  await expect(kari.locator(".qm-stor")).toHaveText("Svaret er sendt");
  await nett(page, true);
  await expect(page.locator("#qp-svart")).toHaveText("1 av 2 har svart", { timeout: 15_000 });
  await svar(ola, "Galt en").click();
  await expect(page.locator(".qp-stilling li").first()).toContainText("Kari");
  await expect(kari.locator(".qm-dom")).toHaveText("Riktig");
  await expect(page.locator(".qp-status")).toHaveCount(0);
});

test("HTML i navn og tekster vises som tekst, på lerretet og på mobilen", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const X = '<img src=x onerror="window.__xss=1">';
  const fil = { ...RASK, subject: `Tittel ${X}`, questions: [{ ...spm(`Spørsmål ${X}`, `Riktig ${X}`), cooldown: 3, note: `Note ${X}`, historieapp: { kort: "artist:muddy" } }] };
  const feil = await forbered(page, { rolle: null });
  await apneSpillet(page, "qhtml111", fil);
  const kode = await lagRom(page);
  const m = await mobil(browser, kode, null);
  await m.locator("#qm-navn").fill("<b onclick=x>K&i");
  await m.locator("#qm-bli .btn").click();
  await expect(m.locator(".qm-stor")).toContainText("<b onclick=x>K&i");
  await expect(page.locator(".qp-med li span")).toHaveText("<b onclick=x>K&i");
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(m.locator(".qm-spm")).toHaveText(`Spørsmål ${X}`);
  await svar(m, "Riktig").click();
  await expect(page.locator(".qp-note")).toHaveText(`Note ${X}`);
  await expect(m.locator(".qm-note")).toHaveText(`Note ${X}`);
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(page.locator(".qp-pall .p1 b")).toHaveText("<b onclick=x>K&i");
  await expect(m.locator(".qm-midt")).toContainText("Takk for spillet, <b onclick=x>K&i");
  for (const p of [page, m]) expect(await p.evaluate(() => window.__xss)).toBeUndefined();
  expect(appFeil(feil)).toEqual([]);
});

// ----------------------------------------------------------------------------
//  Solo og duell
// ----------------------------------------------------------------------------

const synlig = () => skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, quiz: false, duell: false, egneLister: false } });
async function aapneFor(id, fil) {
  const q = await leggQuiz(id, fil, { sjekket: true, apen: true });
  await skrivDok("content", "apneQuizer", { quizer: { [id]: apenPost(q) } });
  await synlig();
  await byggTestpakke();
  return q;
}
const bredde = (p) => p.evaluate(() => [...document.querySelectorAll(".modal-backdrop.open .modal, #quiz, body")].map((e) => e.scrollWidth - e.clientWidth).filter((x) => x > 1));

test("solo: et dobbeltklikk på «Neste» svarer ikke på det neste spørsmålet", async ({ page }) => {
  // Lange spørsmål og svar, så et svar ligger der knappen lå.
  const lang = (n) => ({ ...spm(`Spørsmål ${n}. ${"Lang tekst som tar plass. ".repeat(5)}`, "Riktig"), note: "" });
  await aapneFor("qdobbel11", { ...FIL, questions: [lang(1), lang(2), lang(3), lang(4)] });
  await forbered(page);
  await apne(page, "/index.html?quiz=1");
  await page.locator('[data-so-quiz="qdobbel11"]').click();
  await page.locator(`${S} [type="submit"]`).click();
  await page.locator(`${S} [data-so-svar]`, { hasText: "Riktig" }).click();
  const k = await page.locator(`${S} [data-so="neste"]`).boundingBox();
  // Svaret flyttes dit knappen er, så testen ikke er avhengig av oppsettet.
  await page.addStyleTag({ content: `${S} .so-spill:has([data-so-svar]) [data-so-svar="0"] { position: fixed; left: ${k.x}px; top: ${k.y}px; width: ${k.width}px; height: ${k.height}px; z-index: 5; }` });
  await page.mouse.dblclick(k.x + k.width / 2, k.y + k.height / 2);
  await expect(page.locator(`${S} .ov-topp`)).toContainText("Spørsmål 2 av 4");
  await page.waitForTimeout(400);
  await expect(page.locator(`${S} .so-dom, ${S} .qp-svar.fasit`)).toHaveCount(0);
});

test("solo og duell med HTML og lange ord: ingenting kjøres, og ingenting stikker ut på en mobil", async ({ browser }) => {
  test.setTimeout(75_000);
  const L = "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft", X = '<img src=x onerror="window.__xss=1">';
  const fil = { ...FIL, subject: `${X}${L}`, questions: [{ ...spm(`${L} ${X}`, `${X}${L}`), note: `${L}${L} ${X}` }] };
  const q = await aapneFor("qlang1111", fil);
  const c = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true }), p = await c.newPage();
  const feil = await forbered(p);
  await apne(p, "/index.html?quiz=1");
  await expect(p.locator('[data-so-quiz="qlang1111"]')).toBeVisible();
  expect(await bredde(p)).toEqual([]);
  await p.locator('[data-so-quiz="qlang1111"]').click();
  expect(await bredde(p)).toEqual([]);
  await p.locator(`${S} [type="submit"]`).click();
  await expect(p.locator(`${S} [data-so-svar]`)).toHaveCount(4);
  expect(await bredde(p)).toEqual([]);
  await p.locator(`${S} [data-so-svar]`, { hasText: "Galt en" }).click();
  expect(await bredde(p)).toEqual([]);
  await p.locator(`${S} [data-so="neste"]`).click();
  await expect(p.locator("#so-resultat")).toHaveText("0 av 1 riktige");
  expect(await bredde(p)).toEqual([]);
  expect(await p.evaluate(() => window.__xss)).toBeUndefined();
  // Duellen, der navnet også kommer fra en annen mobil.
  await rtdb("duell/654321", { oppsett: { quiz: JSON.stringify(nyDuell({ id: q.id, tittel: q.tittel, sporsmal: duellSporsmal(q) })), tid: 10, laget: Date.now() }, spillere: { a: { n: "<b onclick=x>K&iWWWW", t: 1 }, b: { n: "WWWWWWWWWWWWWWWWWWWW", t: 2 } } });
  await p.evaluate(() => localStorage.setItem("pensum-duell", JSON.stringify({ kode: "654321", hvem: "b", navn: "WWWWWWWWWWWWWWWWWWWW" })));
  await p.goto("/quiz.html?emulator=1");
  await p.locator("[data-du-svar]", { hasText: "Galt en" }).click({ timeout: 15_000 });
  expect(await bredde(p)).toEqual([]);
  await expect(p.locator(".so-dom")).toBeVisible({ timeout: 15_000 });
  await expect(p.locator(".du-tavle")).toContainText("<b onclick=x>K&iWWWW");
  expect(await bredde(p)).toEqual([]);
  await p.locator('[data-du="klar"]').click();
  await expect(p.locator("#du-resultat")).toBeVisible();
  expect(await bredde(p)).toEqual([]);
  expect(await p.evaluate(() => window.__xss)).toBeUndefined();
  expect(appFeil(feil)).toEqual([]);
});

async function duellrom(q, kode, mer = {}) {
  await rtdb(`duell/${kode}`, { oppsett: { quiz: JSON.stringify(nyDuell({ id: q.id, tittel: q.tittel, sporsmal: duellSporsmal(q) })), tid: 10, laget: Date.now() }, spillere: { a: { n: "Kari", t: 1 }, b: { n: "Ola", t: 2 } }, ...mer });
}
async function duellant(browser, kode, hvem, navn, forst = null) {
  const c = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true });
  if (forst) await forst(c);
  const p = await c.newPage();
  p._feil = await forbered(p);
  await p.addInitScript(([k, h, n]) => { if (!sessionStorage.getItem("satt")) { sessionStorage.setItem("satt", "1"); localStorage.setItem("pensum-duell", JSON.stringify({ kode: k, hvem: h, navn: n })); } }, [kode, hvem, navn]);
  await p.goto("/quiz.html?emulator=1");
  return p;
}
const ETT = { ...FIL, subject: "Ett", questions: [FIL.questions[0]] };

test("duell: den ene går rett etter siste spørsmål, og den andre får likevel resultatet", async ({ browser }) => {
  test.setTimeout(60_000);
  const q = await aapneFor("qett11111", ETT);
  await duellrom(q, "654321");
  const [a, b] = await Promise.all([duellant(browser, "654321", "a", "Kari"), duellant(browser, "654321", "b", "Ola")]);
  await a.locator("[data-du-svar]", { hasText: "Muddy" }).click({ timeout: 15_000 });
  await b.locator("[data-du-svar]", { hasText: "Galt en" }).click();
  await expect(b.locator(".so-dom")).toContainText("Feil");
  await a.locator('[data-du="klar"]').click();
  await expect(a.locator("#du-resultat")).toHaveText("Du vant!");
  await a.locator('[data-du="ut"]').click();
  await expect(a).toHaveURL(/index\.html/);
  await expect.poll(() => rtdb("duell/654321")).toBeNull();
  await b.locator('[data-du="klar"]').click();
  await expect(b.locator("#du-resultat")).toHaveText("Kari vant");
  await expect(b.locator('[data-du="omkamp"]')).toHaveCount(0);
  expect(appFeil([...a._feil, ...b._feil])).toEqual([]);
});

test("duell: begge trykker omkamp samtidig og havner i samme rom", async ({ browser }) => {
  test.setTimeout(60_000);
  const q = await aapneFor("qett11111", ETT);
  await duellrom(q, "654321");
  const [a, b] = await Promise.all([duellant(browser, "654321", "a", "Kari"), duellant(browser, "654321", "b", "Ola")]);
  await a.locator("[data-du-svar]", { hasText: "Muddy" }).click({ timeout: 15_000 });
  await b.locator("[data-du-svar]", { hasText: "Muddy" }).click();
  await Promise.all([a, b].map((p) => p.locator('[data-du="klar"]').click()));
  await Promise.all([a, b].map((p) => expect(p.locator('[data-du="omkamp"]')).toBeVisible()));
  await Promise.all([a, b].map((p) => p.evaluate(() => document.querySelector('[data-du="omkamp"]').click())));
  await Promise.all([a, b].map((p) => expect(p.locator("#du-spm")).toBeVisible({ timeout: 15_000 })));
  await expect.poll(async () => Object.keys(await rtdb("duell")).length).toBe(1);
  expect(appFeil([...a._feil, ...b._feil]).filter((f) => !/permission_denied/i.test(f))).toEqual([]);
});

test("duell: avslutte uten nett, og rommet ryddes av den som er igjen", async ({ browser }) => {
  test.setTimeout(75_000);
  const q = await aapneFor("qrask111", RASK);
  await duellrom(q, "654321");
  let nett;
  const [a, b] = await Promise.all([duellant(browser, "654321", "a", "Kari"), duellant(browser, "654321", "b", "Ola")]);
  await expect(a.locator("#du-spm")).toBeVisible({ timeout: 15_000 });
  await a.locator('[data-du="spor"]').click();
  await a.locator('[data-du="avslutt"]').click();
  await expect(b.locator("#du-resultat")).toHaveText("Kari avsluttet duellen");
  await b.locator('[data-du="ut"]').click();
  await expect(b).toHaveURL(/index\.html/);
  await expect.poll(() => rtdb("duell/654321")).toBeNull();
  // Uten nett skal «Ja» virke med en gang, ikke først når nettet er tilbake.
  await duellrom(q, "765432");
  const c = await duellant(browser, "765432", "a", "Kari", async (x) => { nett = await nettbryter(x); });
  await expect(c.locator("#du-spm")).toBeVisible({ timeout: 15_000 });
  await nett(c, false);
  await c.locator('[data-du="spor"]').click();
  await c.locator('[data-du="avslutt"]').click();
  await expect(c.locator("#du-resultat")).toHaveText("Du avsluttet duellen", { timeout: 6_000 });
});

test("solo: quizen stenges mens den tas, og to faner i samme quiz", async ({ context }) => {
  test.setTimeout(60_000);
  await aapneFor("qrask111", RASK);
  const [a, b] = [await context.newPage(), await context.newPage()];
  const feil = [];
  for (const p of [a, b]) feil.push(await forbered(p));
  await apne(a, "/index.html?quiz=1");
  await a.locator('[data-so-quiz="qrask111"]').click();
  await a.locator(`${S} [type="submit"]`).click();
  await a.locator(`${S} [data-so-svar]`, { hasText: "Muddy" }).click();
  await a.locator(`${S} [data-so="neste"]`).click();
  // Fane to fortsetter der fane en er.
  await apne(b, "/index.html?quiz=1");
  await expect(b.locator('[data-so-quiz="qrask111"]')).toContainText("På nr. 2 av 3");
  await b.locator('[data-so-quiz="qrask111"]').click();
  await expect(b.locator(`${S} [type="submit"]`)).toHaveText("Fortsett på nr. 2");
  // Læreren stenger. Runden kan likevel gjøres ferdig.
  await skrivDok("content", "apneQuizer", { quizer: {} });
  await leggQuiz("qrask111", RASK, { sjekket: true });
  await a.locator(`${S} [data-so-svar]`, { hasText: "Chess" }).click();
  await a.locator(`${S} [data-so="neste"]`).click();
  await a.locator("#so-tekst").fill("1954");
  await a.locator(`${S} [type="submit"]`).click();
  await a.locator(`${S} [data-so="neste"]`).click();
  await expect(a.locator("#so-resultat")).toHaveText("3 av 3 riktige");
  // Fane to har en gammel visning. Den får beskjed, og resultatet står.
  await b.locator(`${S} [type="submit"]`).click();
  await expect(b.locator(`${S} [role="alert"]`)).toHaveText("Quizen er ikke åpen lenger.");
  expect(await a.evaluate(() => JSON.parse(localStorage.getItem("pensum-quiz-solo")).quizer.qrask111.runder.length)).toBe(1);
  expect(appFeil(feil.flat())).toEqual([]);
});

test("quizlista for en som har vært inne før: den fylles når pensumet er lest, og følger læreren", async ({ page }) => {
  await aapneFor("qrask111", RASK);
  const feil = await forbered(page);
  await apne(page, "/index.html");
  await expect(page.locator(".nav-quiz")).toBeVisible();
  // Nå husker nettleseren at quizene er slått på, så lista åpnes før pensumet er her.
  await apne(page, "/index.html?quiz=1");
  await expect(page.locator('[data-so-quiz="qrask111"]')).toBeVisible();
  await page.locator('[data-so-quiz="qrask111"]').focus();
  const q = await leggQuiz("qny111111", { ...RASK, subject: "Åpnet nå" }, { sjekket: true, apen: true });
  await skrivDok("content", "apneQuizer", { quizer: { qrask111: apenPost(await leggQuiz("qrask111", RASK, { sjekket: true, apen: true })), qny111111: apenPost(q) } });
  await byggTestpakke();
  await expect(page.locator('[data-so-quiz="qny111111"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-so-quiz="qrask111"]')).toBeFocused();
  expect(appFeil(feil)).toEqual([]);
});

test("læreren avbryter: mobilene får beskjed og slipper forbindelsen, og kan bli med på neste", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await forbered(page, { rolle: null });
  await apneSpillet(page);
  const kode = await lagRom(page);
  const kari = await mobil(browser, kode, "Kari");
  await expect(page.locator(".qp-med h3")).toHaveText("1 er med");
  await page.locator(`${V} [data-qp="avslutt"]`).click();
  await page.locator(".modal-valg").getByRole("button", { name: "Avslutt" }).click();
  await expect(kari.locator(".qm-feil")).toHaveText("Quizen er over.");
  await expect.poll(() => kari.evaluate(async () => (await import("/js/quiz/spill-lager.js")).erTilkoblet())).toBe(false);
  await page.locator('#modal-quiz [data-qk="spill"]').click();
  const ny = await lagRom(page);
  await kari.locator("#qm-kode").fill(ny);
  await kari.locator("#qm-bli .btn").click();
  await expect(kari.locator(".qm-stor")).toHaveText("Du er med, Kari");
  await expect(page.locator(".qp-med h3")).toHaveText("1 er med");
});
