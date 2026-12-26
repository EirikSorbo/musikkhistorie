// ============================================================================
//  STUDENTOMRÅDET NÅR NOE GÅR GALT (v7.72), i emulatoren
// ----------------------------------------------------------------------------
//  Bare quizresultater lagret, ødelagte data, full og sperret lagring, to faner,
//  HTML i det studenten skriver, og lange ord på en mobil.
// ============================================================================
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { såFrø, skrivDok, rydd, INNHOLD, ARTISTER } from "./frø.mjs";
import { forbered, apne, appFeil } from "./hjelp.mjs";
import { FIL, leggQuiz } from "./quiz-frø.mjs";
import { apenPost } from "../../js/quiz/quiz-modell.js";

const synlighet = { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, egneLister: false, oving: false, quiz: false, duell: false } };
test.beforeEach(async () => {
  await såFrø();
  await skrivDok("content", "synlighet", synlighet);
  await skrivDok("artists", "muddy", { ...ARTISTER.muddy, punkter: ["Tok deltabluesen til Chicago"] });
  const q = await leggQuiz("qapen111", FIL, { sjekket: true, apen: true });
  await skrivDok("content", "apneQuizer", { quizer: { qapen111: apenPost(q) } });
});
test.afterAll(async () => { await rydd(); });

const oversikt = (page) => page.locator("#modal-mine-lister");
const kort = (page) => page.locator("#modal-detail");
const S = "#modal-solo";
const NOKLER = ["pensum-lister", "pensum-historikk", "pensum-notater", "pensum-oving", "pensum-quiz-solo"];
const lagret = (page) => page.evaluate((n) => Object.fromEntries(n.map((k) => [k, localStorage.getItem(k)])), NOKLER);
// Legges inn bare første gang siden lastes.
const med = (page, data) => page.addInitScript((d) => {
  if (sessionStorage.getItem("lagt")) return;
  sessionStorage.setItem("lagt", "1");
  for (const [k, v] of Object.entries(d)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
}, data);
const post = (vis, navn) => ({ vis, navn, lagt: 1 });

// Går gjennom alt: liste, notat, øving og quiz. Skal virke uansett lagring.
async function brukAlt(page) {
  await apne(page, "/index.html?vis=artist:muddy");
  await kort(page).locator(".liste-knapp").click();
  await page.locator(".melding-felt").fill("Min liste");
  await page.getByRole("button", { name: "Lag liste" }).click();
  await expect(kort(page).locator(".liste-knapp")).toHaveClass(/er-med/);
  await kort(page).locator(".modal-head .notat-knapp").click();
  await kort(page).locator(".notat-felt textarea").fill("Et notat");
  await kort(page).locator('[data-notat="ferdig"]').click();
  await expect(kort(page).locator(".notat-vist")).toContainText("Et notat");
  await page.waitForTimeout(2300);   // så lenge må kortet stå for å telle som sett
  await page.keyboard.press("Escape");
  await page.locator(".nav .nav-lister").click();
  await expect(oversikt(page).locator("[data-ml-liste]")).toHaveCount(1);
  await oversikt(page).getByRole("tab", { name: "Notater" }).click();
  await expect(oversikt(page)).toContainText("Et notat");
  await oversikt(page).getByRole("tab", { name: "Sett og hørt" }).click();
  await oversikt(page).getByRole("tab", { name: "Lister" }).click();
  await oversikt(page).locator("[data-ml-liste]").click();
  await page.locator("#modal-min-liste").getByRole("button", { name: /^Øv/ }).click();
  await page.locator("#modal-ov").getByRole("button", { name: "Vis punktene" }).click();
  await page.locator("#modal-ov").locator(`[data-ov="kan"]`).click();
  for (let i = 0; i < 4 && await page.locator(".modal-backdrop.open").count(); i++) await page.keyboard.press("Escape");
  await page.locator(".nav-quiz").click();
  await page.locator('[data-so-quiz="qapen111"]').click();
  await page.locator(`${S} [type="submit"]`).click();
  for (const t of ["Muddy Waters", "Chess"]) {
    await page.locator(`${S} [data-so-svar]`, { hasText: t }).click();
    await page.locator(`${S} [data-so="neste"]`).click();
  }
  await page.locator("#so-tekst").fill("1954");
  await page.locator(`${S} [type="submit"]`).click();
  await page.locator(`${S} [data-so="neste"]`).click();
  await expect(page.locator("#so-resultat")).toHaveText("3 av 3 riktige");
  await page.keyboard.press("Escape");
}

test("bare quizresultater: kopien og «Slett alt» virker, og resultatet kommer tilbake", async ({ context }) => {
  const page = await context.newPage(), b = await context.newPage();
  await forbered(page); await forbered(b);
  await apne(b, "/index.html?lister=1");
  await expect(oversikt(b).getByRole("button", { name: "Ta kopi" })).toBeDisabled();
  await med(page, { "pensum-quiz-solo": { v: 1, quizer: { qapen111: { runder: [{ tid: 1000, p: 2, av: 3 }] } } } });
  await apne(page, "/index.html?lister=1");
  await expect(oversikt(page).getByRole("button", { name: "Ta kopi" })).toBeEnabled();
  await expect(oversikt(b).getByRole("button", { name: "Ta kopi" })).toBeEnabled();
  const [ned] = await Promise.all([page.waitForEvent("download"), oversikt(page).getByRole("button", { name: "Ta kopi" }).click()]);
  const innhold = readFileSync(await ned.path());
  await oversikt(page).getByRole("button", { name: "Slett alt i denne nettleseren" }).click();
  await page.locator(".modal-melding").getByRole("button", { name: "Slett alt" }).click();
  await expect(oversikt(page).getByRole("button", { name: "Ta kopi" })).toBeDisabled();
  await page.locator("#ml-fil").setInputFiles({ name: "k.json", mimeType: "application/json", buffer: innhold });
  await expect(page.locator("#kvittering")).toHaveText("1 quizresultat");
  await expect(oversikt(page).getByRole("button", { name: "Ta kopi" })).toBeEnabled();
});

test("vanlig lagring: alt brukes, og alt er der etter en omlasting", async ({ page }) => {
  test.setTimeout(75_000);
  const feil = await forbered(page);
  await brukAlt(page);
  const foer = await lagret(page);
  for (const k of NOKLER) expect(foer[k], k).not.toBeNull();
  // Kopien, «Slett alt» og hent: nøyaktig det samme, bortsett fra spørsmålene i en ferdig runde.
  await apne(page, "/index.html?lister=1");
  const [ned] = await Promise.all([page.waitForEvent("download"), oversikt(page).getByRole("button", { name: "Ta kopi" }).click()]);
  const innhold = readFileSync(await ned.path());
  await oversikt(page).getByRole("button", { name: "Slett alt i denne nettleseren" }).click();
  await page.locator(".modal-melding").getByRole("button", { name: "Slett alt" }).click();
  await expect.poll(async () => Object.values(await lagret(page)).filter(Boolean)).toEqual([]);
  await page.locator("#ml-fil").setInputFiles({ name: "k.json", mimeType: "application/json", buffer: innhold });
  await expect(page.locator("#kvittering")).toContainText("quizresultat");
  const etter = await lagret(page), les = (x, k) => JSON.parse(x[k]);
  expect(les(etter, "pensum-lister").lister).toEqual(les(foer, "pensum-lister").lister);
  expect(les(etter, "pensum-notater").notater).toEqual(les(foer, "pensum-notater").notater);
  expect(les(etter, "pensum-oving").svar).toEqual(les(foer, "pensum-oving").svar);
  expect(les(etter, "pensum-quiz-solo").quizer.qapen111.runder).toEqual(les(foer, "pensum-quiz-solo").quizer.qapen111.runder);
  expect(appFeil(feil)).toEqual([]);
});

for (const [navn, verdi] of [["avkuttet", '{"v":1,"lister":[{"id'], ["feil form", '["x",null,3]'], ["null", "null"]]) {
  test(`ødelagte data (${navn}): alt virker, og det gamle legges til side`, async ({ page }) => {
    test.setTimeout(75_000);
    const feil = await forbered(page);
    await med(page, Object.fromEntries(NOKLER.map((k) => [k, verdi])));
    await brukAlt(page);
    if (navn === "avkuttet") expect(await page.evaluate(() => localStorage.getItem("pensum-lister-skadet"))).toBe(verdi);
    expect(appFeil(feil)).toEqual([]);
  });
}

test("en runde i quizen som er lagret halvt: quizen kan tas på nytt", async ({ page }) => {
  const feil = await forbered(page);
  await med(page, { "pensum-quiz-solo": { v: 1, quizer: { qapen111: { runder: [{ tid: 1, p: 1, av: 3 }], runde: { tid: 5, maate: "valg", klokke: 0, sporsmal: [{ question: "Uten svar" }, null], svar: [null] } } } } });
  await apne(page, "/index.html?quiz=1");
  await page.locator('[data-so-quiz="qapen111"]').click();
  await page.locator(`${S} [type="submit"]`).click();
  await expect(page.locator(`${S} [data-so-svar]`)).toHaveCount(4);
  expect(appFeil(feil)).toEqual([]);
});

for (const [navn, sperr] of [["full", ["setItem"]], ["sperret", ["getItem", "setItem", "removeItem"]]]) {
  test(`lagringen er ${navn}: alt virker til siden lukkes, og vinduet sier fra`, async ({ page }) => {
    test.setTimeout(75_000);
    const feil = await forbered(page);
    await page.addInitScript((metoder) => {
      for (const m of metoder) {
        const ekte = Storage.prototype[m];
        Storage.prototype[m] = function (k, ...r) {
          if (this === window.localStorage && !["pensum-klasse", "pensum-role"].includes(k)) throw new DOMException("sperret", "QuotaExceededError");
          return ekte.call(this, k, ...r);
        };
      }
    }, sperr);
    await brukAlt(page);
    await page.locator(".nav .nav-lister").click();
    await expect(page.locator("#ml-lagring-tekst")).toContainText("Nettleseren lagrer ikke");
    await expect(oversikt(page).getByRole("button", { name: "Ta kopi" })).toBeEnabled();
    expect(appFeil(feil)).toEqual([]);
  });
}

test("HTML og lange ord i lister og notater: vises som tekst, og ingenting stikker ut på en mobil", async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true }), page = await c.newPage();
  const feil = await forbered(page);
  const X = '<img src=x onerror="window.__xss=1">', L = "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft";
  await med(page, {
    "pensum-lister": { v: 1, lister: [{ id: "a", navn: `${X}${L}`, laget: 1, endret: 1, poster: [post("artist:muddy", "Muddy"), post("artist:borte", `${X}${L}`)] }] },
    "pensum-notater": { v: 1, notater: { "artist:muddy": { tekst: `${X} ${L}${L}`, spor: true, navn: "Muddy", endret: 5 }, "artist:borte": { tekst: "b", spor: false, navn: `${X}${L}`, endret: 4 } } },
  });
  const bredde = () => page.evaluate(() => [...document.querySelectorAll(".modal-backdrop.open .modal, body")].map((e) => e.scrollWidth - e.clientWidth).filter((x) => x > 1));
  await apne(page, "/index.html?lister=1");
  await expect(oversikt(page).locator(".ml-navn")).toHaveText(`${X}${L}`.slice(0, 80));
  expect(await bredde()).toEqual([]);
  await oversikt(page).getByRole("tab", { name: "Notater" }).click();
  await expect(oversikt(page)).toContainText(L);
  expect(await bredde()).toEqual([]);
  await oversikt(page).getByRole("tab", { name: "Lister" }).click();
  await oversikt(page).locator("[data-ml-liste]").click();
  await expect(page.locator("#modal-min-liste h2")).toHaveText(`${X}${L}`.slice(0, 80));
  expect(await bredde()).toEqual([]);
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(kort(page).locator(".notat-vist")).toContainText(X);
  expect(await bredde()).toEqual([]);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(appFeil(feil)).toEqual([]);
});

test("to faner: et åpent notat i den ene mister ikke det som skrives i den andre", async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  for (const p of [a, b]) { await forbered(p); await apne(p, "/index.html?vis=artist:muddy"); await expect(kort(p)).toHaveClass(/open/); }
  await kort(a).locator(".modal-head .notat-knapp").click();
  await kort(a).locator(".notat-felt textarea").fill("Fra fane en");
  await kort(a).locator('[data-notat="ferdig"]').click();
  await expect(kort(b).locator(".notat-vist")).toContainText("Fra fane en");
  await kort(b).locator(".modal-head .notat-knapp").click();
  await expect(kort(b).locator(".notat-felt textarea")).toHaveValue("Fra fane en");
  await kort(b).locator(".notat-felt textarea").fill("Fra fane en, og to");
  await kort(b).locator('[data-notat="ferdig"]').click();
  await expect(kort(a).locator(".notat-vist")).toContainText("Fra fane en, og to");
});
