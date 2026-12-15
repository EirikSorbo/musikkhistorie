// ============================================================================
//  GJESTEVISNINGEN (v7.56), i emulatoren
// ----------------------------------------------------------------------------
//  Gjestekoden (js/gate.js) slipper gjesten forbi sperren og inn i
//  lærervisningen uten innlogging. Ingenting lagres (js/data/store.js),
//  studentenes navn, kommentarer og koder er skjult (js/data/gjest.js), og
//  gjesten leser samlepakken som studentene.
//
//  Gjestekoden står i localStorage som etter at den er skrevet inn, uten
//  klassekoden. Init-skriptet kjører ved hver lasting, så det setter koden
//  bare første gang (ellers kunne «Avslutt gjestevisning» ikke prøves).
//  Selve frasen står ikke i repoet: testen for lenken kjører bare når
//  GJESTEKODE er satt i miljøet.
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, skrivDok, lesDok, byggTestpakke, rydd, ARTISTER } from "./frø.mjs";
import { apne, LAERER, appFeil } from "./hjelp.mjs";

test.beforeEach(async () => { await såFrø(); });
test.afterAll(async () => { await rydd(); });

async function somGjest(page, { kode = true } = {}) {
  await page.addInitScript((medKode) => {
    try {
      if (!sessionStorage.getItem("e2e-gjest-klar")) {
        sessionStorage.setItem("e2e-gjest-klar", "1");
        localStorage.removeItem("pensum-klasse");
        if (medKode) localStorage.setItem("pensum-gjest", "1");
      }
      sessionStorage.setItem("pensum-emulator", "1");
    } catch (e) { /* lagringen er alltid tilgjengelig i testnettleseren */ }
  }, kode);
  const feil = [];
  page.on("pageerror", (e) => feil.push(String(e?.message || e)));
  page.on("console", (m) => { if (m.type() === "error") feil.push(m.text()); });
  return feil;
}

const velkommen = (page) => page.locator(".modal-melding").filter({ hasText: "Gjestevisning" });

// Første lasting i fanen: velkomstvinduet kommer og klikkes vekk.
async function apneSomGjest(page) {
  await apne(page, "/teacher.html");
  await expect(page.locator("body")).toHaveClass(/er-gjest/);
  await expect(velkommen(page)).toBeVisible();
  await velkommen(page).getByRole("button", { name: "OK" }).click();
  await expect(velkommen(page)).toHaveCount(0);
  await expect(page.locator("#artist-list")).toContainText("Muddy Waters");
}

test("gjesten ser lærervisningen og et velkomstvindu én gang, uten innlogging og uten feil", async ({ page }) => {
  const feil = await somGjest(page);
  await apne(page, "/teacher.html");
  await expect(velkommen(page)).toBeVisible();
  await expect(velkommen(page)).toContainText("Du ser lærervisningen og kan åpne alt, men ingenting du gjør blir lagret.");
  await velkommen(page).getByRole("button", { name: "OK" }).click();
  await expect(velkommen(page)).toHaveCount(0);
  await expect(page.locator("body")).toHaveClass(/is-teacher/);
  await expect(page.locator("body")).toHaveClass(/er-gjest/);
  await expect(page.locator("#gate")).toBeHidden();
  await expect(page.locator("#pass-gate")).toHaveCount(0);
  await expect(page.locator("#desk-body")).toContainText("Skrivebord");
  // Vinduet kommer ikke igjen ved neste lasting i samme fane.
  await page.reload();
  await expect(page.locator("#artist-list")).toContainText("Muddy Waters");
  await page.waitForTimeout(1000);
  await expect(velkommen(page)).toHaveCount(0);
  // Innstillingene: «Avslutt gjestevisning» i stedet for «Logg ut».
  await page.locator('[data-open-modal="modal-settings"]').click();
  await expect(page.locator("#gjest-avslutt")).toBeVisible();
  await expect(page.locator("#logout")).toBeHidden();
  await expect(page.locator("#innst-konto")).toContainText("Gjestevisning");
  // Engangsmigreringen av plateselskapene skriver ikke for gjesten.
  await page.waitForTimeout(1500);
  expect((await lesDok("content", "plateselskap-stax")).navn).toBeUndefined();
  expect(appFeil(feil)).toEqual([]);
});

test("gjesten kan åpne Rediger og sende, men ingenting lagres og beskjeden vises", async ({ page }) => {
  const feil = await somGjest(page);
  await apneSomGjest(page);
  await page.locator('#artist-list [data-action="edit"][data-id="muddy"]').click();
  const vindu = page.locator("#modal-artist-skjema");
  await expect(vindu).toHaveClass(/open/);
  await vindu.locator('[data-felt="geography"]').fill("Chicago, Illinois");
  await vindu.locator('[data-steg-knapp="4"]').click();
  await vindu.locator("[data-as-send]").click();
  await expect(page.locator("#gjest-beskjed")).toBeVisible();
  await expect(page.locator("#gjest-beskjed")).toHaveText("Gjestevisning: endringen ble ikke lagret.");
  await page.waitForTimeout(1500);
  expect((await lesDok("artists", "muddy")).geography).toBe(ARTISTER.muddy.geography);
  // Beskjeden forsvinner av seg selv.
  await expect(page.locator("#gjest-beskjed")).toBeHidden({ timeout: 8000 });
  expect(appFeil(feil).filter((f) => !f.includes("Gjestevisning"))).toEqual([]);
});

test("gjesten ser ikke studentenes navn, kommentarer eller returkoder", async ({ page }) => {
  await skrivDok("artists", "wolf", {
    ...ARTISTER.otis, name: "Howlin' Wolf", status: "pending", proposedBy: "Kari Studentesen",
    studentComment: "Hemmelig kommentar fra Kari.", innsendtKode: "KODE42", returKode: "KODE42",
  });
  await skrivDok("pendingEdits", "e1", {
    entityType: "artist", entityId: "bessie", entityName: "Bessie Smith",
    proposedFields: { geography: "Tennessee" }, proposedBy: "Ola Elevsen", status: "pending",
    createdAt: new Date(),
  });
  const feil = await somGjest(page);
  await apneSomGjest(page);
  // Artistforslaget vises i lista via Skrivebordet, endringsforslaget i sitt vindu.
  await page.locator('[data-desk="review-artists"]').click();
  await expect(page.locator("#artist-list")).toContainText("Howlin' Wolf");
  await expect(page.locator("#artist-list")).toContainText("(navn skjult)");
  await expect(page.locator("#pending-edits-list")).toContainText("Bessie Smith");
  // textContent tar med det som er tegnet, også i lukkede vinduer.
  const tekst = await page.locator("body").textContent();
  for (const hemmelig of ["Kari Studentesen", "Hemmelig kommentar", "KODE42", "Ola Elevsen"]) {
    expect(tekst, `«${hemmelig}» skal ikke synes for gjesten`).not.toContain(hemmelig);
  }
  expect(appFeil(feil)).toEqual([]);
});

test("gjesten leser samlepakken: en endring i samlingen synes først når pakken er bygget", async ({ page }) => {
  const feil = await somGjest(page);
  await apneSomGjest(page);
  await skrivDok("artists", "wolf", { ...ARTISTER.otis, name: "Howlin' Wolf" }, { pakke: false });
  await page.reload();
  await expect(page.locator("#artist-list")).toContainText("Muddy Waters");
  await page.waitForTimeout(1500);
  await expect(page.locator("#artist-list")).not.toContainText("Howlin' Wolf");
  await byggTestpakke();
  await page.reload();
  await expect(page.locator("#artist-list")).toContainText("Howlin' Wolf");
  expect(appFeil(feil)).toEqual([]);
});

test("Avslutt gjestevisning i Innstillinger: koden glemmes, og sperren kommer tilbake", async ({ page }) => {
  await somGjest(page);
  await apneSomGjest(page);
  await page.locator('[data-open-modal="modal-settings"]').click();
  await page.locator("#gjest-avslutt").click();
  await expect(page.locator("#pass-gate")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("pensum-gjest"))).toBeNull();
});

test("logger læreren inn i en gjesteøkt, blir siden lærerens igjen", async ({ page }) => {
  const feil = await somGjest(page);
  await apneSomGjest(page);
  await page.waitForFunction(() => !!window.__pensumTest);
  await page.evaluate((e) => window.__pensumTest.loggInn(e), LAERER);
  await expect(page.locator("body")).not.toHaveClass(/er-gjest/);
  await expect(page.locator("body")).toHaveClass(/is-teacher/);
  await expect(page.locator("#gjest-avslutt")).toBeHidden();
  await expect(velkommen(page)).toHaveCount(0);
  // Læreren kan lagre: Rediger skriver i databasen.
  await page.locator('#artist-list [data-action="edit"][data-id="muddy"]').click();
  const vindu = page.locator("#modal-artist-skjema");
  await vindu.locator('[data-felt="geography"]').fill("Chicago, Illinois");
  await vindu.locator('[data-steg-knapp="4"]').click();
  await vindu.locator("[data-as-send]").click();
  await expect(vindu).not.toHaveClass(/open/);
  await expect.poll(async () => (await lesDok("artists", "muddy")).geography).toBe("Chicago, Illinois");
  expect(appFeil(feil)).toEqual([]);
});

test("gjestekoden som lenke slipper rett inn i gjestevisningen", async ({ page }) => {
  test.skip(!process.env.GJESTEKODE, "frasen står ikke i repoet; sett GJESTEKODE for å prøve lenken");
  await somGjest(page, { kode: false });
  await apne(page, `/teacher.html?kode=${encodeURIComponent(process.env.GJESTEKODE)}`);
  await expect(page.locator("body")).toHaveClass(/er-gjest/);
  await expect(velkommen(page)).toBeVisible();
  await expect(page.locator("#artist-list")).toContainText("Muddy Waters");
  expect(page.url()).not.toContain("kode=");
});
