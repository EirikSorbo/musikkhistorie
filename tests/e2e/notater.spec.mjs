// ============================================================================
//  NOTATER (v7.63), i emulatoren
// ----------------------------------------------------------------------------
//  Studentens egne notater på kortene og i spilleren, spørsmålene til timen,
//  kopien og utskriften. Alt ligger i nettleseren.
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
const kort = (page) => page.locator("#modal-detail");
const spiller = (page) => page.locator("#modal-yt");
const dialog = (page) => page.locator(".modal-melding");
const knapp = (modal) => modal.locator(".modal-head .notat-knapp");
const tekst = (modal) => modal.locator(".notat-felt textarea");
const vist = (modal) => modal.locator(".notat-vist");
const spor = (modal) => modal.getByLabel("Spør om dette i timen");
const lagret = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("pensum-notater") || "null")?.notater || {});
const tekster = async (page) => Object.fromEntries(Object.entries(await lagret(page)).map(([k, n]) => [k, n.tekst]));

// Rader: [vis, tekst, spør, navn]. Den første er endret sist.
async function medNotater(page, ...rader) {
  await page.addInitScript((r) => {
    if (sessionStorage.getItem("notater-lagt")) return;
    sessionStorage.setItem("notater-lagt", "1");
    localStorage.setItem("pensum-notater", JSON.stringify({
      v: 1, notater: Object.fromEntries(r.map(([vis, t, s, navn], i) => [vis, { tekst: t, spor: !!s, navn: navn || vis, endret: 1000 - i }])),
    }));
  }, rader);
}
async function apneFanen(page) {
  await apne(page, "/index.html?lister=1");
  await oversikt(page).getByRole("tab", { name: "Notater" }).click();
}

test("på kortet: skrive, lagre av seg selv, lese igjen, endre og slette", async ({ page }) => {
  const feil = await forbered(page);
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(knapp(kort(page))).toHaveAccessibleName("Skriv et notat");
  await expect(kort(page).locator(".notat-felt")).toHaveCount(0);
  await knapp(kort(page)).click();
  await expect(tekst(kort(page))).toBeFocused();
  await expect(knapp(kort(page))).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.type("Elektrisk slide.");
  await expect(kort(page).locator(".notat-status")).toHaveText("Lagret i nettleseren");
  expect(await tekster(page)).toEqual({ "artist:muddy": "Elektrisk slide." });

  // Escape lagrer og lukker feltet, ikke kortet. Teksten står på kortet.
  await page.keyboard.type(" Chicago.");
  await page.keyboard.press("Escape");
  await expect(kort(page)).toHaveClass(/open/);
  await expect(vist(kort(page))).toBeFocused();
  await expect(vist(kort(page))).toContainText("Elektrisk slide. Chicago.");
  await expect(kort(page).locator(".notat-merke")).toBeHidden();

  await apne(page, "/index.html?vis=artist:muddy");
  await expect(vist(kort(page))).toContainText("Elektrisk slide. Chicago.");
  await expect(knapp(kort(page))).toHaveAccessibleName("Notatet ditt");
  await vist(kort(page)).click();
  await spor(kort(page)).check();
  await kort(page).getByRole("button", { name: "Ferdig", exact: true }).click();
  await expect(kort(page).locator(".notat-merke")).toBeVisible();
  expect((await lagret(page))["artist:muddy"]).toMatchObject({ spor: true, navn: "Muddy Waters" });

  await vist(kort(page)).click();
  await kort(page).getByRole("button", { name: "Slett", exact: true }).click();
  await expect(dialog(page)).toContainText("Slette notatet til «Muddy Waters»?");
  await dialog(page).getByRole("button", { name: "Avbryt" }).click();
  await expect(tekst(kort(page))).toHaveValue("Elektrisk slide. Chicago.");
  await kort(page).getByRole("button", { name: "Slett", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Slett", exact: true }).click();
  await expect(kort(page).locator(".notat-felt")).toBeHidden();
  await expect(knapp(kort(page))).toHaveAccessibleName("Skriv et notat");
  await expect(knapp(kort(page))).toBeFocused();
  expect(await lagret(page)).toEqual({});
  expect(appFeil(feil)).toEqual([]);
});

test("et kort lukket midt i skrivingen, og et nytt kort i samme vindu, blander ikke notatene", async ({ page }) => {
  await forbered(page);
  await apne(page, "/index.html?vis=artist:muddy");
  await knapp(kort(page)).click();
  await page.keyboard.type("Om Muddy");
  await kort(page).locator(".modal-close").first().click();
  await expect(kort(page)).not.toHaveClass(/open/);
  expect(await tekster(page)).toEqual({ "artist:muddy": "Om Muddy" });
  await apne(page, "/index.html?vis=artist:bessie");
  await expect(vist(kort(page))).toHaveCount(0);
  await knapp(kort(page)).click();
  await expect(tekst(kort(page))).toHaveValue("");
  await page.keyboard.type("Om Bessie");
  // Siden lastes på nytt før lagringen har rukket å gå av seg selv.
  await page.reload();
  await expect(vist(kort(page))).toContainText("Om Bessie");
  expect(await tekster(page)).toEqual({ "artist:muddy": "Om Muddy", "artist:bessie": "Om Bessie" });
});

test("i spilleren: notatet blir på låta det ble skrevet til når neste låt starter", async ({ page }) => {
  await skrivDok("artists", "muddy", { ...ARTISTER.muddy, musicExamples: ["a", "b"].map((x) => ({ label: `Låt ${x}`, url: `https://youtu.be/${x.repeat(11)}` })) });
  await forbered(page);
  await page.addInitScript(() => localStorage.setItem("pensum-lister", JSON.stringify({ v: 1, lister: [
    { id: "a", navn: "Blues", laget: 1, endret: 1, poster: ["a", "b"].map((x) => ({ vis: `yt:${x.repeat(11)}`, navn: `Låt ${x}`, lagt: 1 })) },
  ] })));
  await apne(page, "/index.html?lister=1");
  await oversikt(page).getByRole("button", { name: /Blues/ }).click();
  await page.locator("#modal-min-liste").getByRole("button", { name: "Spill av" }).click();
  await expect.poll(() => page.evaluate(() => window.__yt?.naa?.getPlayerState())).toBe(1);
  await knapp(spiller(page)).click();
  await page.keyboard.type("Bassen");
  await page.evaluate(() => window.__yt.slutt());
  await expect(page.locator("#yt-tittel")).toHaveText("Låt b (Muddy Waters)");
  await expect(tekst(spiller(page))).toBeFocused();
  await expect(spiller(page).locator(".notat-gjelder")).toHaveText("til Låt a (Muddy Waters)");
  await page.keyboard.type(" går i ro");
  // Feltet forlates: nå viser spilleren låta som spilles.
  await page.locator("#yt-ko-forrige").focus();
  await expect(spiller(page).locator(".notat-felt")).toBeHidden();
  await expect(knapp(spiller(page))).toHaveAccessibleName("Skriv et notat");
  expect(await tekster(page)).toEqual({ "yt:aaaaaaaaaaa": "Bassen går i ro" });
  await page.keyboard.press("Enter");
  await expect(vist(spiller(page))).toContainText("Bassen går i ro");
});

test("fanen: spørsmålene for seg, kopiert samlet, og ferdig spurt", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await skrivDok("artists", "borte", { ...ARTISTER.muddy, name: "Skjult Artist", status: "hidden" });
  await forbered(page);
  await medNotater(page,
    ["artist:muddy", "Hvorfor Chicago?", true], ["tiår:1950", "", true, "1950-tallet"],
    ["artist:bessie", "Husk\nplatene", false], ["artist:borte", "Om en som er skjult", false, "Skjult Artist"]);
  await apneFanen(page);
  const sporsmal = page.locator("#nt-spor"), alle = page.locator("#nt-alle");
  await expect(page.locator("#nt-spor-tittel")).toHaveText("Spør om dette i timen (2)");
  await expect(sporsmal.locator(".ml-navn")).toHaveText(["Muddy Waters", "1950-tallet"]);
  await expect(alle.locator(".ml-navn")).toHaveText(["Bessie Smith", "Skjult Artist"]);
  await expect(alle.locator("li").nth(1)).toContainText("ikke tilgjengelig nå");
  await expect(alle.locator("li").nth(1)).toContainText("Om en som er skjult");
  await expect(alle.locator("li").nth(1).getByRole("button")).toHaveCount(1);

  await oversikt(page).getByRole("button", { name: "Kopier spørsmålene" }).click();
  await expect(page.locator("#kvittering")).toHaveText("2 spørsmål er kopiert");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Muddy Waters: Hvorfor Chicago?\n\n1950-tallet");

  // Ferdig spurt: med tekst blir det et vanlig notat, uten tekst er det borte.
  await sporsmal.getByRole("button", { name: "Ferdig spurt: Muddy Waters" }).click();
  await expect(sporsmal.locator(".ml-navn")).toHaveText(["1950-tallet"]);
  await expect(alle.locator(".ml-navn")).toHaveText(["Muddy Waters", "Bessie Smith", "Skjult Artist"]);
  await sporsmal.getByRole("button", { name: "Ferdig spurt: 1950-tallet" }).click();
  await expect(page.locator("#nt-spor-tom")).toBeVisible();
  await expect(oversikt(page).getByRole("button", { name: "Kopier spørsmålene" })).toBeHidden();
  await expect(alle.locator("li")).toHaveCount(3);

  await alle.getByRole("button", { name: "Slett notatet: Skjult Artist" }).click();
  await dialog(page).getByRole("button", { name: "Slett", exact: true }).click();
  await expect(alle.locator("li")).toHaveCount(2);

  // Raden åpner kortet, og en endring der vises i fanen under.
  await alle.locator("li").first().getByRole("button").first().click();
  await vist(kort(page)).click();
  await page.keyboard.type(" Og når?");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(alle.locator("li").first()).toContainText("Hvorfor Chicago? Og når?");
});

test("kopien tar med notatene, og «Slett alt» sletter dem", async ({ page }) => {
  await forbered(page);
  await medNotater(page, ["artist:muddy", "Slide", true], ["artist:bessie", "Husk", false]);
  await apneFanen(page);
  const [ned] = await Promise.all([page.waitForEvent("download"), oversikt(page).getByRole("button", { name: "Ta kopi" }).click()]);
  const buffer = readFileSync(await ned.path());
  await oversikt(page).getByRole("button", { name: "Slett alt i denne nettleseren" }).click();
  await expect(dialog(page)).toContainText("notatene");
  await dialog(page).getByRole("button", { name: "Slett alt" }).click();
  await expect(page.locator("#nt-alle-tom")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("pensum-notater"))).toBeNull();
  await page.locator("#ml-fil").setInputFiles({ name: "kopi.json", mimeType: "application/json", buffer });
  await expect(page.locator("#kvittering")).toHaveText("2 notater hentet");
  await expect(page.locator("#nt-spor .ml-navn")).toHaveText(["Muddy Waters"]);
});

test("utskriften: notatene er et eget valg, av til studenten huker det på", async ({ page }) => {
  await forbered(page);
  await page.addInitScript(() => { if (!localStorage.getItem("pensum-utskrift")) localStorage.setItem("pensum-utskrift", JSON.stringify({ valg: ["artist:muddy", "tiår:1950"] })); });
  // Bryterne huskes fra forsiden. Uten dem er utskriften stengt for studentene.
  await apne(page, "/index.html");
  await page.waitForFunction(() => localStorage.getItem("pensum-synlighet"));
  await apne(page, "/utskrift.html");
  await expect(page.locator("#hefte")).toContainText("Muddy Waters");
  await expect(page.getByLabel("Notatene mine"), "uten notater er det ingenting å velge").toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("pensum-notater", JSON.stringify({ v: 1, notater: {
    "artist:muddy": { tekst: "Slide <b>nå</b>", spor: true, navn: "Muddy Waters", endret: 2 },
    "tiår:1950": { tekst: "Etterkrigstid", spor: false, navn: "1950-tallet", endret: 1 },
    "artist:bessie": { tekst: "Ikke i heftet", spor: false, navn: "Bessie Smith", endret: 1 },
  } })));
  await page.reload();
  await expect(page.locator("#hefte")).toContainText("Muddy Waters");
  await expect(page.locator(".h-notat")).toHaveCount(0);
  await page.getByLabel("Notatene mine").check();
  await expect(page.locator(".h-notat")).toHaveCount(2);
  await expect(page.locator(".h-artist .h-notat")).toHaveText("Notatet mitt · Spør om dette i timenSlide <b>nå</b>");
  await expect(page.locator(".h-tiaar .h-notat")).toContainText("Etterkrigstid");
});

test("læreren og bryteren av: verken ikonet, notatene eller valget i utskriften", async ({ page }) => {
  await forbered(page, { rolle: "teacher" });
  await medNotater(page, ["artist:muddy", "Skrevet før", true]);
  await loggInnSomLaerer(page);
  await page.locator(".nav [data-lister]").click();
  await oversikt(page).getByRole("tab", { name: "Notater" }).click();
  await expect(page.locator("#ml-panel-notater")).toContainText("du kan ikke se dem");
  await expect(page.locator("#ml-panel-notater")).not.toContainText("Skrevet før");
  // Læreren har valgt Student på forsiden før, i samme nettleser.
  await page.addInitScript(() => localStorage.setItem("pensum-role", "student"));
  await page.addInitScript(() => localStorage.setItem("pensum-utskrift", JSON.stringify({ valg: ["artist:muddy"], deler: { "notater.mine": true } })));
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(page.locator("body")).toHaveClass(/laerer-okt/);
  await expect(kort(page).locator(".liste-knapp")).toBeVisible();
  await expect(knapp(kort(page))).toBeHidden();
  await expect(kort(page).locator(".notat-felt")).toBeHidden();
  await apne(page, "/utskrift.html");
  await expect(page.locator("#hefte")).toContainText("Muddy Waters");
  await expect(page.locator(".h-notat")).toHaveCount(0);
});

test("bryteren av: studentene ser ikke notatene, men de er der når den slås på igjen", async ({ page }) => {
  await skrivDok("content", "synlighet", INNHOLD.synlighet);
  await forbered(page);
  await medNotater(page, ["artist:muddy", "Skrevet før", false]);
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  await expect(knapp(kort(page))).toBeHidden();
  await expect(kort(page).locator(".notat-felt")).toBeHidden();
  await skrivDok("content", "synlighet", synlighet({ egneLister: false }));
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(vist(kort(page))).toContainText("Skrevet før");
});

test("i gjennomgangen av en time: tastene skriver i feltet, og neste kort får sitt eget", async ({ page }) => {
  await skrivDok("content", "synlighet", synlighet({ egneLister: false, fraTimene: false }));
  await skrivDok("content", "presentasjoner", { planer: { t1: {
    tittel: "Bluestimen", dato: "2026-11-12", laget: "2026-11-12T10:00:00.000Z", delt: true, stopp: [{ vis: "artist:muddy" }, { vis: "artist:bessie" }],
  } } });
  const feil = await forbered(page);
  await apne(page, "/index.html");
  await page.locator(".nav [data-visning]").click();
  await page.locator("#modal-fra-timene .sj-rad").click();
  // Pila virker først når timen er hentet. Til da står det «…».
  await expect(page.locator("#pres-teller")).toHaveText("Oversikt");
  await page.locator("#pres-neste").click();
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  await knapp(kort(page)).click();
  await page.keyboard.type("Slå opp b og s ");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  await expect(tekst(kort(page))).toHaveValue("Slå opp b og s ");
  await page.locator("#pres-neste").click();
  await expect(page.locator("#detail-name")).toHaveText("Bessie Smith");
  await expect(kort(page).locator(".notat-felt")).toBeHidden();
  expect(await tekster(page)).toEqual({ "artist:muddy": "Slå opp b og s" });
  expect(appFeil(feil)).toEqual([]);
});
