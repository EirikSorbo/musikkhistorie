// ============================================================================
//  SAMLEPAKKEN TIL STUDENTENE, FASE 2 (v7.54), i emulatoren
// ----------------------------------------------------------------------------
//  Studentsidene leser studentversjonen i config i stedet for samlingene.
//  Testene skriver i samlingene uten å bygge pakken på nytt ({ pakke: false }):
//  da ser studentene den gamle teksten til pakken bygges, mens den som leser
//  direkte (reserven, nødbryteren, læreren) ser den nye med en gang.
//  Artistkortet åpnes med ?vis=artist:bessie og lastes på nytt for å se.
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, skrivDok, byggTestpakke, rydd, ARTISTER } from "./frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";

const GAMMEL = ARTISTER.bessie.description;
const NY = "Keiserinnen av bluesen.";
const kort = (page) => page.locator("#modal-detail");

async function visBessie(page) {
  await apne(page, "/index.html?vis=artist:bessie");
  await expect(kort(page)).toHaveClass(/open/);
}

async function endreBessie(valg) {
  await skrivDok("artists", "bessie", { ...ARTISTER.bessie, description: NY }, valg);
}

test.afterAll(async () => { await rydd(); });

test("studentene leser pakken: en endring i samlingen synes først når pakken er bygget", async ({ page }) => {
  await såFrø();
  const feil = await forbered(page);
  await visBessie(page);
  await expect(kort(page)).toContainText(GAMMEL);
  await endreBessie({ pakke: false });
  await page.reload();
  await expect(kort(page)).toHaveClass(/open/);
  await expect(kort(page)).toContainText(GAMMEL);
  await page.waitForTimeout(1500);
  await expect(kort(page)).not.toContainText(NY);
  await byggTestpakke();
  await page.reload();
  await expect(kort(page)).toContainText(NY);
  expect(appFeil(feil)).toEqual([]);
});

test("reserven: uten pakke leser studentsiden samlingene direkte", async ({ page }) => {
  await såFrø({ pakke: false });
  const feil = await forbered(page);
  await visBessie(page);
  await expect(kort(page)).toContainText(GAMMEL);
  await endreBessie();
  await page.reload();
  await expect(kort(page)).toContainText(NY);
  expect(appFeil(feil)).toEqual([]);
});

test("nødbryteren: aktiv false i manifestet gir direkte lesing", async ({ page }) => {
  await såFrø();
  await byggTestpakke({ aktiv: false });
  const feil = await forbered(page);
  await endreBessie({ pakke: false });
  await visBessie(page);
  await expect(kort(page)).toContainText(NY);
  expect(appFeil(feil)).toEqual([]);
});

test("læreren leser direkte også på forsiden", async ({ page }) => {
  await såFrø();
  const feil = await forbered(page, { rolle: "teacher" });
  await loggInnSomLaerer(page);
  await endreBessie({ pakke: false });
  await visBessie(page);
  await expect(kort(page)).toContainText(NY);
  expect(appFeil(feil)).toEqual([]);
});

test("en endring når studentene når lærersiden er åpen: lærerens nettleser bygger pakken", async ({ browser }) => {
  await såFrø();
  const student = await browser.newPage();
  const laerer = await browser.newPage();
  const feil = [...await forbered(student), ...await forbered(laerer, { rolle: null })];
  await loggInnSomLaerer(laerer);
  await endreBessie({ pakke: false });
  await expect.poll(async () => {
    await visBessie(student);
    return kort(student).textContent();
  }, { timeout: 30000, intervals: [2000] }).toContain(NY);
  expect(appFeil(feil)).toEqual([]);
  await student.close();
  await laerer.close();
});
