// ============================================================================
//  ØV PÅ LISTA (v7.64), i emulatoren
// ----------------------------------------------------------------------------
//  Kortene med oppsummeringspunkter, runden, resultatet, kopien og bryteren.
//  Svarene ligger i nettleseren.
// ============================================================================
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { såFrø, skrivDok, rydd, INNHOLD, ARTISTER } from "./frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";

const synlighet = (student) => ({ ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, ...student } });

test.beforeEach(async () => {
  await såFrø();
  await skrivDok("content", "synlighet", synlighet({ egneLister: false, oving: false }));
  await skrivDok("artists", "muddy", { ...ARTISTER.muddy, punkter: ["Tok deltabluesen til Chicago", "Spilte elektrisk *slide*"] });
  await skrivDok("artists", "bessie", { ...ARTISTER.bessie, punkter: ["Den mest solgte bluessangeren"] });
  await skrivDok("genreDescriptions", "Electric blues", { main: { description: "Elektrisk blues fra Chicago.", punkter: ["Forsterket gitar og munnspill"] } });
  await skrivDok("tech", "slide", { name: "Lydpotte", type: "innovasjon", status: "active", category: "Instrument", adoptedYear: 1950, description: "Tekst.", punkter: ["Et rør på fingeren"] });
});
test.afterAll(async () => { await rydd(); });

const oversikt = (page) => page.locator("#modal-mine-lister");
const enListe = (page) => page.locator("#modal-min-liste");
const ov = (page) => page.locator("#modal-ov");
const navn = (page) => page.locator("#ov-navn");
const tall = (page) => page.locator("#ov-tall");
const knapp = (page, tekst) => ov(page).getByRole("button", { name: tekst, exact: true });
const svarene = (page) => page.evaluate(() => Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem("pensum-oving") || '{"svar":{}}').svar).map(([k, s]) => [k, s.kan])));

// Tre som kan øves på, og to som ikke kan: Otis har ingen punkter, og et tiår har det aldri.
const POSTER = [["artist:muddy", "Muddy Waters"], ["artist:otis", "Otis Redding"], ["artist:bessie", "Bessie Smith"], ["tiår:1950", "1950-tallet"], ["sjanger:Electric blues", "Electric blues"]];
async function medListe(page, poster = POSTER) {
  await page.addInitScript((p) => {
    if (sessionStorage.getItem("liste-lagt")) return;
    sessionStorage.setItem("liste-lagt", "1");
    localStorage.setItem("pensum-lister", JSON.stringify({ v: 1, lister: [{ id: "a", navn: "Blues", laget: 1, endret: 1, poster: p.map(([vis, n]) => ({ vis, navn: n, lagt: 1 })) }] }));
  }, poster);
}
async function apneLista(page) {
  await apne(page, "/index.html?lister=1");
  await oversikt(page).getByRole("button", { name: /Blues/ }).click();
  await expect(enListe(page)).toHaveClass(/open/);
}
async function svar(page, tekst) {
  await knapp(page, "Vis punktene").click();
  await knapp(page, tekst).click();
}

test("en runde: snu, svare, det usikre en gang til, og resultatet", async ({ page }) => {
  const feil = await forbered(page);
  await medListe(page);
  await apneLista(page);
  await enListe(page).getByRole("button", { name: "Øv", exact: true }).click();
  await expect(ov(page).locator("h2")).toHaveText("Øv: Blues");
  await expect(navn(page)).toHaveText("Muddy Waters");
  await expect(tall(page)).toHaveText("1 av 3");
  await expect(page.locator("#ov-utelatt")).toContainText("2 i lista er ikke med.");
  await expect(page.locator("#ov-svar")).toBeHidden();
  await expect(knapp(page, "Kan")).toBeHidden();
  await expect(knapp(page, "Vis punktene")).toBeFocused();

  // Med tastaturet: punktene får fokus, og svarene er de neste.
  await page.keyboard.press("Enter");
  await expect(page.locator("#ov-svar")).toBeFocused();
  await expect(page.locator("#ov-svar li")).toHaveText(["Tok deltabluesen til Chicago", "Spilte elektrisk slide"]);
  await expect(page.locator("#ov-svar em")).toHaveText("slide");
  await knapp(page, "Usikker").click();
  await expect(navn(page)).toHaveText("Bessie Smith");
  await expect(page.locator("#ov-svar")).toBeHidden();
  await expect(knapp(page, "Vis punktene")).toBeFocused();
  expect(await svarene(page), "lagret med en gang").toEqual({ "artist:muddy": false });
  await svar(page, "Kan");
  await expect(navn(page)).toHaveText("Electric blues");
  await expect(tall(page)).toHaveText("3 av 3");
  await svar(page, "Kan");

  // Muddy en gang til. «Kan» nå endrer ikke svaret.
  await expect(tall(page)).toHaveText("En gang til: 1 av 1");
  await expect(navn(page)).toHaveText("Muddy Waters");
  await svar(page, "Kan");
  await expect(page.locator("#ov-resultat")).toHaveText("Du kunne 2 av 3");
  await expect(page.locator("#ov-resultat")).toBeFocused();
  await expect(page.locator("#ov-usikre .ml-navn")).toHaveText(["Muddy Waters"]);
  expect(await svarene(page)).toEqual({ "artist:muddy": false, "artist:bessie": true, "sjanger:Electric blues": true });

  // Raden åpner kortet oppå, og ← fører tilbake.
  await page.locator("#ov-usikre button").click();
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  await page.keyboard.press("Escape");
  await expect(ov(page)).toHaveClass(/open/);

  await ov(page).getByRole("button", { name: "Øv på det usikre" }).click();
  await expect(tall(page)).toHaveText("1 av 1");
  await svar(page, "Kan");
  await expect(page.locator("#ov-resultat")).toHaveText("Du kunne kortet");
  await expect(page.locator("#ov-usikre")).toBeHidden();
  await knapp(page, "Ferdig").click();
  await expect(ov(page)).not.toHaveClass(/open/);
  await expect(enListe(page)).toHaveClass(/open/);
  expect(appFeil(feil)).toEqual([]);
});

test("avbrutt midt i: svarene er lagret, og det usikre kommer først neste gang", async ({ page }) => {
  await forbered(page);
  await medListe(page);
  await apneLista(page);
  await enListe(page).getByRole("button", { name: "Øv", exact: true }).click();
  await svar(page, "Kan");
  await svar(page, "Usikker");
  await page.keyboard.press("Escape");
  await expect(ov(page)).not.toHaveClass(/open/);
  await apneLista(page);
  await enListe(page).getByRole("button", { name: "Øv", exact: true }).click();
  for (const n of ["Bessie Smith", "Electric blues", "Muddy Waters"]) {
    await expect(navn(page)).toHaveText(n);
    await svar(page, "Kan");
  }
  await expect(page.locator("#ov-resultat")).toHaveText("Du kunne alle 3");
});

test("«Åpne kortet» fra punktene, og en innovasjon kan øves på. Uten noe å øve på er knappen borte", async ({ page }) => {
  await forbered(page);
  await medListe(page, [["tech:slide", "Lydpotte"], ["artist:otis", "Otis Redding"]]);
  await apneLista(page);
  await enListe(page).getByRole("button", { name: "Øv", exact: true }).click();
  await expect(page.locator("#ov-type")).toHaveText("Innovasjon");
  await knapp(page, "Vis punktene").click();
  await ov(page).getByRole("button", { name: "Åpne kortet: Lydpotte" }).click();
  await expect(page.locator("#modal-tech-detail")).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(knapp(page, "Kan")).toBeVisible();
  await page.keyboard.press("Escape");
  await enListe(page).getByRole("button", { name: "Ta ut: Lydpotte" }).click();
  await expect(enListe(page).getByRole("button", { name: "Øv", exact: true })).toBeHidden();
});

test("kopien tar med svarene, og «Slett alt» sletter dem", async ({ page }) => {
  await forbered(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("lagt")) return;
    sessionStorage.setItem("lagt", "1");
    localStorage.setItem("pensum-oving", JSON.stringify({ v: 1, svar: { "artist:muddy": { kan: false, tid: 5 }, "artist:bessie": { kan: true, tid: 4 } } }));
  });
  await apne(page, "/index.html?lister=1");
  const [ned] = await Promise.all([page.waitForEvent("download"), oversikt(page).getByRole("button", { name: "Ta kopi" }).click()]);
  const buffer = readFileSync(await ned.path());
  await oversikt(page).getByRole("button", { name: "Slett alt i denne nettleseren" }).click();
  await page.locator(".modal-melding").getByRole("button", { name: "Slett alt" }).click();
  await expect(oversikt(page).getByRole("button", { name: "Ta kopi" })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem("pensum-oving"))).toBeNull();
  await page.locator("#ml-fil").setInputFiles({ name: "kopi.json", mimeType: "application/json", buffer });
  await expect(page.locator("#kvittering")).toHaveText("2 svar fra øvingen");
  expect(await svarene(page)).toEqual({ "artist:muddy": false, "artist:bessie": true });
});

test("bryteren: skjult for studentene til læreren slår den på, og læreren har øvingen hele tiden", async ({ page, browser }) => {
  await skrivDok("content", "synlighet", synlighet({ egneLister: false }));
  await forbered(page);
  await medListe(page);
  await apneLista(page);
  await expect(enListe(page).getByRole("button", { name: "Del" })).toBeVisible();
  await expect(enListe(page).getByRole("button", { name: "Øv", exact: true })).toBeHidden();

  const larer = await (await browser.newContext()).newPage();
  await forbered(larer, { rolle: "teacher" });
  await medListe(larer);
  await loggInnSomLaerer(larer);
  await apneLista(larer);
  await expect(enListe(larer).getByRole("button", { name: "Øv", exact: true })).toBeVisible();
  await larer.context().close();

  await skrivDok("content", "synlighet", synlighet({ egneLister: false, oving: false }));
  await apneLista(page);
  await expect(enListe(page).getByRole("button", { name: "Øv", exact: true })).toBeVisible();
});
