// ============================================================================
//  SETT OG HØRT (v7.62), i emulatoren
// ----------------------------------------------------------------------------
//  Kortene studenten har hatt åpne, lytteeksemplene som er merket som hørt, og
//  «Hva mangler jeg?». Alt ligger i nettleseren. Det læreren åpner, og det som
//  åpnes mens bryteren er av, registreres aldri.
// ============================================================================
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { såFrø, skrivDok, rydd, INNHOLD, ARTISTER } from "./frø.mjs";
import { forbered, apne, loggInnSomLaerer, appFeil } from "./hjelp.mjs";
import { falskYouTube } from "./falsk-youtube.mjs";

const synlighet = (student) => ({ ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, ...student } });

test.beforeEach(async ({ context }) => {
  await såFrø();
  await skrivDok("content", "synlighet", synlighet({ egneLister: false }));
  await falskYouTube(context);
});
test.afterAll(async () => { await rydd(); });

const oversikt = (page) => page.locator("#modal-mine-lister");
const mangler = (page) => page.locator("#modal-mangler");
const kvittering = (page) => page.locator("#kvittering");
const historikk = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("pensum-historikk") || "null"));
const settVis = async (page) => Object.keys((await historikk(page))?.sett || {}).sort();

async function medHistorikk(page, sett = [], hort = []) {
  await page.addInitScript(([s, h]) => {
    if (sessionStorage.getItem("historikk-lagt")) return;
    sessionStorage.setItem("historikk-lagt", "1");
    const kart = (l) => Object.fromEntries(l.map((v, i) => [v, Date.now() - i * 1000]));
    localStorage.setItem("pensum-historikk", JSON.stringify({ v: 1, av: false, sett: kart(s), hort: kart(h) }));
  }, [sett, hort]);
}
const hake = (page, id) => page.locator(`[data-galleri-id="${id}"] .sett-merke`);
// Bluesartistene i galleriet i Finn artister.
async function apneGalleriet(page) {
  await apne(page, "/index.html?vis=artister");
  await page.locator("#sp-genre").selectOption({ label: "Blues" });
  await expect(page.locator('[data-galleri-id="muddy"]')).toBeVisible();
}
async function apneFanen(page) {
  await apne(page, "/index.html?lister=1");
  await oversikt(page).getByRole("tab", { name: "Sett og hørt" }).click();
}

test("et kort er sett etter to sekunder, ikke før, og får hake i Finn artister", async ({ page }) => {
  const feil = await forbered(page);
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2300);
  expect(await historikk(page), "lukket før det hadde stått i to sekunder").toBeNull();

  await apneGalleriet(page);
  await expect(hake(page, "muddy")).toBeHidden();
  await page.locator('[data-galleri-id="muddy"]').click();
  await expect.poll(() => settVis(page), { timeout: 5000 }).toEqual(["artist:muddy"]);
  await page.keyboard.press("Escape");
  await expect(hake(page, "muddy")).toBeVisible();
  await expect(hake(page, "bessie")).toBeHidden();
  // Den samme haken i listevisningen.
  await page.locator('[data-treffvisning="liste"]').click();
  await expect(page.locator('.result-row [data-sett-vis="artist:muddy"]')).toBeVisible();
  await expect(page.locator('.result-row [data-sett-vis="artist:bessie"]')).toBeHidden();

  await apneFanen(page);
  await expect(page.locator("#sh-sett-tittel")).toHaveText("Sist sett (1)");
  await expect(page.locator("#sh-sett .ml-apne")).toHaveText(["ArtistMuddy Watersi dag"]);
  await page.locator("#sh-sett .ml-apne").click();
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  expect(appFeil(feil)).toEqual([]);
});

test("hørt: knappen i spilleren og på raden i spillelista er det samme, og spilleren teller ikke som sett", async ({ page }) => {
  const feil = await forbered(page);
  await apne(page, "/index.html?vis=yt:abcdefghijk::30");
  const knapp = page.locator("#modal-yt .hort-boks .hort-knapp");
  await expect(knapp).toHaveText("Merk som hørt");
  await page.waitForTimeout(2300);
  expect(await historikk(page), "avspilling er ikke det samme som hørt").toBeNull();
  await knapp.click();
  await expect(knapp).toHaveText("Hørt");
  await expect(knapp).toBeFocused();
  const h = await historikk(page);
  expect([Object.keys(h.sett), Object.keys(h.hort)]).toEqual([[], ["yt:abcdefghijk"]]);

  await apne(page, "/index.html?vis=lytt");
  await page.locator("#modal-lytt").getByRole("button", { name: /Blues/ }).first().click();
  const rad = page.locator("#modal-spilleliste .hort-rad");
  await expect(rad).toHaveAttribute("aria-pressed", "true");
  await expect(rad).toHaveAttribute("aria-label", "Hoochie Coochie Man (Muddy Waters): hørt");
  await rad.click();
  await expect(rad).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#modal-yt.open"), "knappen starter ikke låta").toHaveCount(0);
  expect((await historikk(page)).hort).toEqual({});
  expect(appFeil(feil)).toEqual([]);
});

test("hva mangler jeg: tallene, vinduet med det som mangler, og avkryssing der", async ({ page }) => {
  await skrivDok("artists", "bessie", { ...ARTISTER.bessie, musicExamples: [{ label: "St. Louis Blues", url: "https://youtu.be/bbbbbbbbbbb", year: 1925 }] });
  await skrivDok("artists", "otis", { ...ARTISTER.otis, status: "removed" });
  const feil = await forbered(page);
  await medHistorikk(page, ["artist:muddy"], ["yt:abcdefghijk"]);
  await apneFanen(page);
  const rad = (navn) => page.locator("#sh-mangler").getByRole("button", { name: new RegExp(`^${navn}:`) });
  await expect(rad("Blues")).toHaveAccessibleName(/^Blues: 1 av \d+ kort sett, 1 av 2 lytteeksempler hørt$/);
  await expect(rad("R&B"), "en metasjanger uten synlige artister er ikke med").toHaveCount(0);

  await oversikt(page).getByRole("button", { name: "Tiår", exact: true }).click();
  await expect(page.locator("#sh-mangler .ml-navn")).toHaveText(["1920-tallet", "1940-tallet"]);
  await expect(rad("1920-tallet")).toHaveAccessibleName("1920-tallet: 0 av 2 kort sett, 0 av 1 lytteeksempler hørt");
  await rad("1920-tallet").click();
  await expect(mangler(page)).toHaveClass(/open/);
  await expect(page.locator("#mg-tall")).toHaveText("Du har sett 0 av 2 kort og hørt 0 av 1 lytteeksempler.");
  await expect(page.locator("#mg-sett .ml-navn")).toHaveText(["1920-tallet", "Bessie Smith"]);

  // Krysset av: raden blir stående, så den kan angres.
  const hort = page.locator("#mg-hort .hort-rad");
  await hort.click();
  await expect(hort).toHaveAttribute("aria-pressed", "true");
  await expect(hort).toBeFocused();
  await expect(page.locator("#mg-hort-tittel")).toHaveText("Ikke hørt (0)");
  await expect(page.getByRole("button", { name: "Spill det du ikke har hørt" })).toBeHidden();
  await hort.click();
  await expect(page.locator("#mg-hort-tittel")).toHaveText("Ikke hørt (1)");
  await page.getByRole("button", { name: "Spill det du ikke har hørt" }).click();
  await expect(page.locator("#yt-tittel")).toHaveText("St. Louis Blues (Bessie Smith)");
  await page.keyboard.press("Escape");

  // Et kort som åpnes herfra, får hake på raden, og fokuset kommer tilbake.
  const bessie = page.locator("#mg-sett").getByRole("button", { name: /Bessie Smith/ });
  await bessie.click();
  await expect.poll(() => settVis(page), { timeout: 5000 }).toContain("artist:bessie");
  await page.keyboard.press("Escape");
  await expect(bessie).toBeFocused();
  await expect(page.locator('#mg-sett [data-rad="artist:bessie"] .sett-merke')).toBeVisible();
  await expect(page.locator("#mg-tall")).toContainText("sett 1 av 2 kort");
  await page.keyboard.press("Escape");
  await expect(rad("1920-tallet")).toHaveAccessibleName(/1 av 2 kort sett/);
  await expect(rad("1920-tallet")).toBeFocused();
  expect(appFeil(feil)).toEqual([]);
});

test("bryteren for historikken, og tømmingen", async ({ page }) => {
  await forbered(page);
  await medHistorikk(page, ["artist:muddy"], ["yt:abcdefghijk"]);
  await page.addInitScript(() => { if (!localStorage.getItem("pensum-lister")) localStorage.setItem("pensum-lister", JSON.stringify({ v: 1, lister: [{ id: "a", navn: "Blues", laget: 1, endret: 1, poster: [] }] })); });
  await apneFanen(page);
  await page.getByLabel("Husk kortene jeg åpner").uncheck();
  await expect(kvittering(page)).toContainText("Nye kort blir ikke husket");
  await apne(page, "/index.html?vis=artist:bessie");
  await expect(page.locator("#detail-name")).toHaveText("Bessie Smith");
  await page.waitForTimeout(2400);
  expect(await settVis(page)).toEqual(["artist:muddy"]);

  await apneFanen(page);
  await expect(page.getByLabel("Husk kortene jeg åpner")).not.toBeChecked();
  await oversikt(page).getByRole("button", { name: "Tøm sett og hørt" }).click();
  await page.locator(".modal-melding").getByRole("button", { name: "Tøm", exact: true }).click();
  await expect(page.locator("#sh-sett-tom")).toBeVisible();
  await expect(page.locator("#sh-hort-tom")).toBeVisible();
  expect(await historikk(page)).toEqual({ v: 1, av: true, sett: {}, hort: {} });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("pensum-lister")).lister.length), "listene er urørt").toBe(1);
});

test("kopien tar med sett og hørt, og «Slett alt» sletter det", async ({ page }) => {
  await forbered(page);
  await medHistorikk(page, ["artist:muddy", "artist:bessie"], ["yt:abcdefghijk"]);
  await apneFanen(page);
  const [ned] = await Promise.all([page.waitForEvent("download"), oversikt(page).getByRole("button", { name: "Ta kopi" }).click()]);
  const buffer = readFileSync(await ned.path());
  await oversikt(page).getByRole("button", { name: "Slett alt i denne nettleseren" }).click();
  await page.locator(".modal-melding").getByRole("button", { name: "Slett alt" }).click();
  await expect(page.locator("#sh-sett-tom")).toBeVisible();
  expect(await historikk(page)).toBeNull();
  await page.locator("#ml-fil").setInputFiles({ name: "kopi.json", mimeType: "application/json", buffer });
  await expect(kvittering(page)).toHaveText("3 nye i Sett og hørt");
  await expect(page.locator("#sh-sett .ml-navn")).toHaveText(["Muddy Waters", "Bessie Smith"]);
});

test("Hørt-lista: ta bort et merke, og fokuset går til neste rad", async ({ page }) => {
  await skrivDok("artists", "muddy", { ...ARTISTER.muddy, musicExamples: ["a", "b", "c"].map((x) => ({ label: `Låt ${x}`, url: `https://youtu.be/${x.repeat(11)}` })) });
  await forbered(page);
  await medHistorikk(page, [], ["a", "b", "c"].map((x) => `yt:${x.repeat(11)}`));
  await apneFanen(page);
  const knapper = page.locator("#sh-hort .hort-rad");
  await expect(knapper).toHaveCount(3);
  await knapper.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#sh-hort .ml-navn")).toHaveText(["Låt a (Muddy Waters)", "Låt c (Muddy Waters)"]);
  await expect(knapper.nth(1)).toBeFocused();
});

test("læreren: ingenting registreres, og verken knappene eller hakene vises", async ({ page }) => {
  const feil = await forbered(page, { rolle: "teacher" });
  await medHistorikk(page, ["artist:muddy"]);
  await loggInnSomLaerer(page);
  await page.locator(".nav [data-lister]").click();
  await oversikt(page).getByRole("tab", { name: "Sett og hørt" }).click();
  await expect(page.locator("#ml-panel-sett")).toContainText("Det du åpner som lærer, registreres ikke.");
  // Læreren har valgt Student på forsiden før, i samme nettleser.
  await page.addInitScript(() => localStorage.setItem("pensum-role", "student"));
  for (const sti of ["/index.html", "/teacher.html"]) {
    await apne(page, `${sti}?vis=artist:bessie`);
    await expect(page.locator("body")).toHaveClass(/laerer-okt|is-teacher/);
    await expect(page.locator("#detail-name")).toHaveText("Bessie Smith");
    await page.waitForTimeout(2400);
    expect(await settVis(page), sti).toEqual(["artist:muddy"]);
  }
  await apne(page, "/index.html?vis=yt:abcdefghijk");
  await expect(page.locator("body")).toHaveClass(/laerer-okt/);
  await expect(page.locator("#modal-yt .liste-knapp")).toBeVisible();
  await expect(page.locator("#modal-yt .hort-knapp")).toBeHidden();
  await apneGalleriet(page);
  await expect(page.locator("body")).toHaveClass(/laerer-okt/);
  await expect(hake(page, "muddy")).toBeHidden();
  expect(appFeil(feil)).toEqual([]);
});

test("bryteren av: ingenting registreres eller vises for studentene", async ({ page }) => {
  await skrivDok("content", "synlighet", INNHOLD.synlighet);
  await forbered(page);
  await medHistorikk(page, ["artist:muddy"]);
  await apne(page, "/index.html?vis=artist:bessie");
  await expect(page.locator("#detail-name")).toHaveText("Bessie Smith");
  await page.waitForTimeout(2400);
  expect(await settVis(page)).toEqual(["artist:muddy"]);
  await apneGalleriet(page);
  await expect(hake(page, "muddy")).toHaveCount(1);
  await expect(hake(page, "muddy")).toBeHidden();
  await apne(page, "/index.html?vis=yt:abcdefghijk");
  await expect(page.locator("#modal-yt")).toHaveClass(/open/);
  await expect(page.locator("#modal-yt .hort-knapp")).toBeHidden();
});

test("kortene i studentens gjennomgang av en time blir sett", async ({ page }) => {
  await skrivDok("content", "synlighet", synlighet({ egneLister: false, fraTimene: false }));
  await skrivDok("content", "presentasjoner", { planer: { t1: {
    tittel: "Bluestimen", dato: "2026-11-12", laget: "2026-11-12T10:00:00.000Z", delt: true, stopp: [{ vis: "artist:muddy" }, { vis: "artist:bessie" }],
  } } });
  await forbered(page);
  await apne(page, "/index.html");
  await page.locator(".nav [data-visning]").click();
  await page.locator("#modal-fra-timene .sj-rad").click();
  // Pila virker først når timen er hentet. Til da står det «…».
  await expect(page.locator("#pres-teller")).toHaveText("Oversikt");
  await page.locator("#pres-neste").click();
  await expect(page.locator("#modal-detail")).toHaveClass(/open/);
  await expect.poll(() => settVis(page), { timeout: 5000 }).toEqual(["artist:muddy"]);
});
