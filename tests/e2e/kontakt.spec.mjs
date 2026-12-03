// ============================================================================
//  KONTAKTVARSELET (v7.53, brukerbestilling 2026-12-03), i emulatoren
// ----------------------------------------------------------------------------
//  Når appen ikke når databasen, står et varsel øverst i stedet for at
//  innholdet står på «Laster …» uten forklaring. Testen stenger Firestore med
//  page.route, slik et nett uten forbindelse ville gjort, og åpner det igjen.
//  Ventetiden kortes ned fra 12 til 1,5 sekunder (__pensumKontaktVentMs).
// ============================================================================
import { test, expect } from "@playwright/test";
import { såFrø, rydd } from "./frø.mjs";
import { forbered, apne, appFeil } from "./hjelp.mjs";

const FIRESTORE = /google\.firestore\.v1\.Firestore\//;

async function kortVent(page) {
  await page.addInitScript(() => { window.__pensumKontaktVentMs = 1500; });
}

test.beforeEach(async () => { await såFrø(); });
test.afterAll(async () => { await rydd(); });

test("vanlig lasting: ingen varsel", async ({ page }) => {
  const feil = await forbered(page);
  await kortVent(page);
  await apne(page, "/index.html");
  await page.waitForTimeout(3000);
  await expect(page.locator("#kontakt-varsel:not([hidden])")).toHaveCount(0);
  expect(appFeil(feil)).toEqual([]);
});

test("uten kontakt med databasen: varsel over vinduene, og det forsvinner når kontakten er tilbake", async ({ page }) => {
  await forbered(page);
  await kortVent(page);
  await page.route(FIRESTORE, (r) => r.abort());
  await apne(page, "/index.html");

  const varsel = page.locator("#kontakt-varsel");
  await expect(varsel).toBeVisible({ timeout: 10000 });
  await expect(varsel).toHaveText(/^Får ikke kontakt med databasen\. Sjekk nettforbindelsen\. Innholdet lastes inn av seg selv/);
  await expect(varsel).not.toHaveClass(/lagret/);
  await expect(varsel).toHaveAttribute("role", "status");
  const stil = await varsel.evaluate((el) => {
    const s = getComputedStyle(el);
    return { position: s.position, z: Number(s.zIndex) };
  });
  expect(stil.position).toBe("fixed");
  expect(stil.z).toBeGreaterThan(100); // over vinduene (--z-modal)

  await page.unroute(FIRESTORE);
  // Firestore prøver straks igjen når nettleseren melder at nettet er tilbake.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(varsel).toBeHidden({ timeout: 45000 });
});
