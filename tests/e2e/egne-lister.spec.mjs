// ============================================================================
//  MINE LISTER (v7.60), i emulatoren
// ----------------------------------------------------------------------------
//  Studenten samler kort og lytteeksempler i egne lister, som ligger i
//  nettleseren. Skjult for studentene til læreren slår på bryteren.
// ============================================================================
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { såFrø, skrivDok, rydd, INNHOLD, ARTISTER } from "./frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";

const synlighet = (student) => ({ ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, ...student } });

test.beforeEach(async () => {
  await såFrø();
  await skrivDok("content", "synlighet", synlighet({ egneLister: false }));
});
test.afterAll(async () => { await rydd(); });

const ikon = (page) => page.locator(".nav .nav-lister");
const oversikt = (page) => page.locator("#modal-mine-lister");
const enListe = (page) => page.locator("#modal-min-liste");
const velger = (page) => page.locator("#modal-velg-liste");
const kvittering = (page) => page.locator("#kvittering");
const rader = (page) => enListe(page).locator(".ml-post .ml-navn");

// Lister som ligger i nettleseren fra før. Bare første gang siden lastes.
async function medLister(page, lister) {
  await page.addInitScript((l) => {
    if (sessionStorage.getItem("lister-lagt")) return;
    sessionStorage.setItem("lister-lagt", "1");
    localStorage.setItem("pensum-lister", JSON.stringify({ v: 1, lister: l }));
  }, lister);
}
const liste = (id, navn, ...poster) => ({ id, navn, laget: 1, endret: 1, poster: poster.map(([vis, n]) => ({ vis, navn: n, lagt: 1 })) });

test("fra kortet til lista: første liste, legge til, åpne, og lista er der etter en ny lasting", async ({ page }) => {
  const feil = await forbered(page);
  await apne(page, "/index.html?vis=artist:muddy");
  const knapp = page.locator("#modal-detail .liste-knapp");
  await expect(knapp).toBeVisible();
  await expect(knapp).toHaveAttribute("aria-label", "Legg til i liste");

  // Ingen lister ennå: appen spør rett etter navnet.
  await knapp.click();
  await expect(velger(page)).toHaveCount(0);
  await page.locator(".melding-felt").fill("Uke 39");
  await page.getByRole("button", { name: "Lag liste" }).click();
  await expect(kvittering(page)).toHaveText("Lagt til i «Uke 39»");
  await expect(knapp).toHaveClass(/er-med/);
  await expect(knapp).toHaveAttribute("aria-label", "Ligger i «Uke 39»");
  await expect(knapp).toBeFocused();
  await page.keyboard.press("Escape");

  // Neste kort: velgeren med lista, fra raden i en artistliste.
  await apne(page, "/index.html?vis=tiår:1920:musikk");
  await page.locator("[data-dv-aktive]").click();
  await page.locator('#modal-artistliste [data-liste-vis="artist:bessie"]').click();
  await expect(page.locator("#modal-detail.open")).toHaveCount(0);
  await expect(velger(page)).toContainText("Bessie Smith");
  await velger(page).getByRole("button", { name: /Uke 39/ }).click();
  await expect(kvittering(page)).toHaveText("Lagt til i «Uke 39»");
  await expect(page.locator('#modal-artistliste [data-liste-vis="artist:bessie"]')).toHaveAttribute("aria-label", "Bessie Smith: Ligger i «Uke 39»");

  await apne(page, "/index.html");
  await ikon(page).click();
  await expect(oversikt(page)).toContainText("2 kort");
  await oversikt(page).getByRole("button", { name: /Uke 39/ }).click();
  await expect(rader(page)).toHaveText(["Muddy Waters", "Bessie Smith"]);
  await enListe(page).getByRole("button", { name: /Bessie Smith/ }).first().click();
  await expect(page.locator("#detail-name")).toHaveText("Bessie Smith");
  // Tilbake går via lista til oversikten.
  await page.keyboard.press("Escape");
  await expect(enListe(page)).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(oversikt(page)).toHaveClass(/open/);
  expect(appFeil(feil)).toEqual([]);
});

test("lytteeksempler: legge til og ta ut fra spilleren, og spille fra lista", async ({ page }) => {
  await forbered(page);
  await medLister(page, [liste("a", "Lytte")]);
  await apne(page, "/index.html?vis=yt:abcdefghijk::30");
  const spiller = page.locator("#modal-yt");
  const knapp = spiller.locator(".liste-knapp");
  await expect(knapp).toBeVisible();
  await knapp.click();
  await expect(velger(page)).toContainText("Hoochie Coochie Man (Muddy Waters)");
  await velger(page).getByRole("button", { name: /Lytte/ }).click();
  await expect(knapp).toHaveClass(/er-med/);
  // Samme knapp tar den ut igjen.
  await knapp.click();
  await expect(velger(page).getByRole("button", { name: /Lytte/ })).toHaveAttribute("aria-pressed", "true");
  await velger(page).getByRole("button", { name: /Lytte/ }).click();
  await expect(kvittering(page)).toHaveText("Tatt ut av «Lytte»");
  await expect(knapp).not.toHaveClass(/er-med/);
  await knapp.click();
  await velger(page).getByRole("button", { name: /Lytte/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".modal-backdrop.open")).toHaveCount(0);

  await ikon(page).click();
  await oversikt(page).getByRole("button", { name: /Lytte/ }).click();
  await expect(page.locator("#ml-tall")).toHaveText("1 lytteeksempel");
  await enListe(page).getByRole("button", { name: /Hoochie Coochie Man/ }).first().click();
  await expect(spiller).toHaveClass(/open/);
  await expect(spiller).toHaveAttribute("data-vis", /^yt:abcdefghijk/);
  await expect(page.locator("#yt-tittel")).toHaveText("Hoochie Coochie Man (Muddy Waters)");
});

test("lista: flytte med tastaturet, ta ut og angre, gi nytt navn og slette", async ({ page }) => {
  const feil = await forbered(page);
  await medLister(page, [liste("a", "Blues", ["artist:muddy", "Muddy"], ["tiår:1950", "1950-tallet"], ["artist:bessie", "Bessie"])]);
  await apne(page, "/index.html?lister=1");
  await expect(oversikt(page)).toHaveClass(/open/);
  await expect(page).not.toHaveURL(/lister=1/);
  await oversikt(page).getByRole("button", { name: /Blues/ }).click();
  await expect(rader(page)).toHaveText(["Muddy Waters", "1950-tallet", "Bessie Smith"]);

  const ned = enListe(page).getByRole("button", { name: "Flytt ned: Muddy Waters" });
  await ned.focus();
  await page.keyboard.press("Enter");
  await expect(rader(page)).toHaveText(["1950-tallet", "Muddy Waters", "Bessie Smith"]);
  await expect(ned).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rader(page)).toHaveText(["1950-tallet", "Bessie Smith", "Muddy Waters"]);
  await expect(enListe(page).getByRole("button", { name: "Flytt opp: Muddy Waters" })).toBeFocused();

  await enListe(page).getByRole("button", { name: "Ta ut: Bessie Smith" }).click();
  await expect(rader(page)).toHaveText(["1950-tallet", "Muddy Waters"]);
  await expect(enListe(page)).toContainText("«Bessie Smith» er tatt ut.");
  await enListe(page).getByRole("button", { name: "Angre" }).click();
  await expect(rader(page)).toHaveText(["1950-tallet", "Bessie Smith", "Muddy Waters"]);

  await enListe(page).getByRole("button", { name: "Gi nytt navn" }).click();
  await page.locator(".melding-felt").fill("Eksamen <b>");
  await page.getByRole("button", { name: "Lagre", exact: true }).click();
  await expect(enListe(page).locator("h2")).toHaveText("Eksamen <b>");

  await enListe(page).getByRole("button", { name: "Slett lista" }).click();
  await page.locator(".modal-melding").getByRole("button", { name: "Slett lista" }).click();
  await expect(enListe(page)).not.toHaveClass(/open/);
  await expect(oversikt(page)).toContainText("Du har ingen lister ennå.");
  expect(appFeil(feil)).toEqual([]);
});

test("skjulte og slettede kort står med navnet sitt, men kan ikke åpnes", async ({ page }) => {
  await skrivDok("artists", "otis", { ...ARTISTER.otis, status: "removed" });
  await forbered(page);
  await medLister(page, [liste("a", "Soul", ["artist:otis", "Otis Redding"], ["artist:borte", "Slettet artist"], ["sjanger:Gammelt navn", "Gammelt navn"], ["artist:muddy", "Gammelt navn på Muddy"])]);
  await apne(page, "/index.html?lister=1");
  await oversikt(page).getByRole("button", { name: /Soul/ }).click();
  await expect(enListe(page).locator(".ml-borte .ml-navn")).toHaveText(["Otis Redding", "Slettet artist", "Gammelt navn"]);
  await expect(enListe(page).locator(".ml-borte").first()).toContainText("ikke tilgjengelig nå");
  await expect(enListe(page).locator("button.ml-apne")).toHaveText(["ArtistMuddy Waters"]);
});

test("kopien: ta kopi, slett alt og hent tilbake. En fremmed fil avvises", async ({ page }) => {
  await forbered(page);
  await medLister(page, [liste("a", "Blues", ["artist:muddy", "Muddy Waters"]), liste("b", "Soul", ["artist:otis", "Otis Redding"])]);
  await apne(page, "/index.html?lister=1");
  const [ned] = await Promise.all([
    page.waitForEvent("download"),
    oversikt(page).getByRole("button", { name: "Ta kopi" }).click(),
  ]);
  expect(ned.suggestedFilename()).toMatch(/^mine-lister-\d{4}-\d{2}-\d{2}\.json$/);
  const innhold = readFileSync(await ned.path());

  await oversikt(page).getByRole("button", { name: "Slett alt i denne nettleseren" }).click();
  await page.locator(".modal-melding").getByRole("button", { name: "Slett alt" }).click();
  await expect(oversikt(page)).toContainText("Du har ingen lister ennå.");
  expect(await page.evaluate(() => localStorage.getItem("pensum-lister"))).toBeNull();

  const fil = page.locator("#ml-fil");
  await fil.setInputFiles({ name: "kopi.json", mimeType: "application/json", buffer: innhold });
  await expect(kvittering(page)).toHaveText("2 lister hentet");
  await expect(oversikt(page).locator(".ml-rad")).toHaveCount(2);

  await fil.setInputFiles({ name: "annet.json", mimeType: "application/json", buffer: Buffer.from('{"artists":[]}') });
  await expect(page.locator(".modal-melding")).toContainText("Dette er ikke en kopi av listene dine.");
});

test("to faner viser det samme", async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  for (const p of [a, b]) { await forbered(p); await apne(p, "/index.html?lister=1"); await expect(oversikt(p)).toHaveClass(/open/); }
  await oversikt(a).getByRole("button", { name: "Ny liste" }).click();
  await a.locator(".melding-felt").fill("Fra den andre fanen");
  await a.getByRole("button", { name: "Lag liste" }).click();
  await expect(oversikt(b)).toContainText("Fra den andre fanen");
});

test("bryteren av: ingenting vises for studentene, men læreren har det", async ({ page, browser }) => {
  await skrivDok("content", "synlighet", INNHOLD.synlighet);
  await forbered(page);
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  await expect(page.locator("#modal-detail .utskrift-ta-med")).toBeVisible();
  await expect(page.locator("#modal-detail .liste-knapp")).toBeHidden();
  await expect(ikon(page)).toBeHidden();
  await apne(page, "/index.html?lister=1");
  await expect(page.locator("#dagens-artist .dagens-navn")).toBeVisible();
  await expect(oversikt(page)).toHaveCount(0);

  const laerer = await (await browser.newContext()).newPage();
  await forbered(laerer, { rolle: "teacher" });
  await loggInnSomLaerer(laerer);
  await expect(ikon(laerer)).toBeVisible();
  await ikon(laerer).click();
  await expect(oversikt(laerer)).toHaveClass(/open/);
  await laerer.context().close();
});

test("studentsidene uten kort fører til vinduet på forsiden", async ({ page }) => {
  await forbered(page);
  await apne(page, "/index.html");
  await expect(ikon(page)).toBeVisible();
  // Innsendingssiden og utskriften kjenner bryteren fra forsiden.
  await apne(page, "/student.html");
  await expect(ikon(page)).toBeVisible();
  await apne(page, "/utskrift.html");
  await ikon(page).click();
  await expect(page).toHaveURL(/index\.html/);
  await expect(oversikt(page)).toHaveClass(/open/);
});

test("i studentens gjennomgang av en time er knappen med, på lærerens lerret ikke", async ({ page, browser }) => {
  await skrivDok("content", "synlighet", synlighet({ egneLister: false, fraTimene: false }));
  await skrivDok("content", "presentasjoner", { planer: { t1: {
    tittel: "Bluestimen", dato: "2026-11-12", laget: "2026-11-12T10:00:00.000Z", delt: true, stopp: [{ vis: "artist:muddy" }, { vis: "artist:bessie" }],
  } } });
  await forbered(page);
  await medLister(page, [liste("a", "Fra timen")]);
  await apne(page, "/index.html");
  await page.locator(".nav [data-visning]").click();
  await page.locator("#modal-fra-timene .sj-rad").click();
  await page.locator("#pres-neste").click();
  await expect(page.locator("#modal-detail")).toHaveClass(/open/);
  const knapp = page.locator("#modal-detail .liste-knapp");
  await expect(knapp).toBeVisible();
  await expect(page.locator("#modal-detail .utskrift-ta-med")).toBeHidden();
  await knapp.click();
  await velger(page).getByRole("button", { name: /Fra timen/ }).click();
  await expect(knapp).toHaveClass(/er-med/);
  // Dialogen flyttet ikke visningen.
  await expect(page.locator("#pres-teller")).toHaveText("1/2");

  const laerer = await (await browser.newContext()).newPage();
  await forbered(laerer, { rolle: "teacher" });
  await loggInnSomLaerer(laerer);
  await apne(laerer, "/index.html?presentasjon=1&vis=artist:muddy");
  await expect(laerer.locator("#modal-detail")).toHaveClass(/open/);
  await expect(laerer.locator("body")).toHaveClass(/presentasjon/);
  await expect(laerer.locator("#modal-detail .liste-knapp")).toBeHidden();
  await laerer.context().close();
});
