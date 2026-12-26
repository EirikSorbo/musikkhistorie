// ============================================================================
//  TILGJENGELIGHET (brukerbestilling 2026-12-03), i emulatoren
// ----------------------------------------------------------------------------
//  Verktøyet axe går gjennom sidene og vinduene slik de vises, og finner brudd
//  på WCAG 2.1 nivå A og AA: knapper uten navn, for svak kontrast, skjemafelt
//  uten etikett, bilder uten alternativ tekst og liknende. Det finner bare en
//  del av problemene; resten må prøves med tastatur og skjermleser.
//
//  STEG 1, DIAGNOSE: testene slår ikke ut. Funnene skrives til
//  test-results/tilgjengelighet.json (eller TILGJENGELIGHET_RAPPORT) og legges
//  ved hver test. Når det læreren vil rette er rettet, blir testen streng
//  (steg 3 i planen): da feiler den på nye alvorlige brudd.
//
//  Et vindu sjekkes for seg (include), så det som ligger bak, telles bare én
//  gang, på forsiden. Fargene sjekkes bare for kontrast: appen bytter
//  aksentfarge hver dag (js/farge.js), og ?farge= viser en bestemt.
// ============================================================================
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { såFrø, rydd, skrivDok, byggTestpakke, INNHOLD, ARTISTER } from "./frø.mjs";
import { leggQuiz, FIL } from "./quiz-frø.mjs";
import { apenPost } from "../../js/quiz/quiz-modell.js";
import { klargjorSpill, mobil, rtdb } from "./spillrom.mjs";
import { duellSporsmal, nyDuell } from "../../js/quiz/duell-modell.js";
import { falskYouTube } from "./falsk-youtube.mjs";
import { forbered, apne, loggInnSomLaerer } from "./hjelp.mjs";

const NIVAA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const FARGER = ["rod", "gronn", "petrol", "kobolt", "fiolett", "plomme"];
const RAPPORT = process.env.TILGJENGELIGHET_RAPPORT || "test-results/tilgjengelighet.json";

const funn = [];

// Innholdet tones inn: kontrasten måles først når animasjonene er ferdige.
// Animasjoner som går i det uendelige (lasteindikatorer) teller ikke.
async function stille(page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => {
    const t = a.effect?.getComputedTiming?.();
    return a.playState !== "running" || !t || t.iterations === Infinity;
  }), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function sjekk(page, testInfo, navn, { inkluder = null, regler = null } = {}) {
  await stille(page);
  let axe = new AxeBuilder({ page });
  axe = regler ? axe.withRules(regler) : axe.withTags(NIVAA);
  if (inkluder) axe = axe.include(inkluder);
  const r = await axe.analyze();
  const brudd = r.violations.map((v) => ({
    regel: v.id,
    alvor: v.impact,
    hjelp: v.help,
    lenke: v.helpUrl,
    noder: v.nodes.map((n) => ({
      hvor: n.target.join(" "),
      html: n.html.slice(0, 300),
      hvorfor: n.failureSummary,
    })),
  }));
  const vurderes = r.incomplete.map((v) => ({ regel: v.id, hjelp: v.help, antall: v.nodes.length }));
  const post = { side: navn, adresse: page.url(), brudd, vurderes };
  funn.push(post);
  await testInfo.attach(`tilgjengelighet-${navn}.json`, {
    body: JSON.stringify(post, null, 2), contentType: "application/json",
  });
  const n = brudd.reduce((s, b) => s + b.noder.length, 0);
  console.log(`[tilgjengelighet] ${navn}: ${brudd.length} regler brutt, ${n} steder`);
  return post;
}

test.beforeAll(async () => { await såFrø(); });
test.afterAll(async () => {
  mkdirSync(dirname(RAPPORT), { recursive: true });
  writeFileSync(RAPPORT, JSON.stringify(funn, null, 2));
  await rydd();
});

test("klassekodesperren", async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    try { localStorage.removeItem("pensum-klasse"); sessionStorage.setItem("pensum-emulator", "1"); } catch (e) { /* alltid tilgjengelig her */ }
  });
  await apne(page, "/index.html");
  const sperre = page.locator("#pass-gate");
  await sperre.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  test.skip(!(await sperre.isVisible()), "sperren vises ikke i emulatoren");
  await sjekk(page, testInfo, "klassekodesperren");
});

test("forsiden", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/index.html");
  await expect(page.locator("#dagens-artist .dagens-navn")).toBeVisible();
  await sjekk(page, testInfo, "forsiden");
});

test("forsiden på mobil", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await forbered(page);
  await apne(page, "/index.html");
  await expect(page.locator("#dagens-artist .dagens-navn")).toBeVisible();
  await sjekk(page, testInfo, "forsiden-mobil");
});

test("artistlista", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/index.html");
  await expect(page.locator("#dagens-artist .dagens-navn")).toBeVisible();
  await page.locator("#btn-artister").click();
  await expect(page.locator("#modal-artister")).toHaveClass(/open/);
  await sjekk(page, testInfo, "artistlista", { inkluder: "#modal-artister" });
});

test("artistkortet", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(page.locator("#detail-name")).toHaveText("Muddy Waters");
  await sjekk(page, testInfo, "artistkortet", { inkluder: "#modal-detail" });
});

test("sjangerkortet", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/index.html?vis=sjanger:Electric%20blues");
  await expect(page.locator("#modal-sjanger")).toHaveClass(/open/);
  await sjekk(page, testInfo, "sjangerkortet", { inkluder: "#modal-sjanger" });
});

test("tiåret", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/index.html?vis=tiår:1950:society");
  await expect(page.locator("#modal-decade-view")).toHaveClass(/open/);
  await sjekk(page, testInfo, "tiaaret", { inkluder: "#modal-decade-view" });
});

test("tidslinja", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/index.html?vis=tidslinje");
  const vindu = page.locator(".modal-backdrop.open").last();
  await expect(vindu).toBeVisible();
  await page.waitForTimeout(1500);
  const id = await vindu.getAttribute("id");
  await sjekk(page, testInfo, "tidslinja", { inkluder: id ? `#${id}` : ".modal-backdrop.open" });
});

test("infovinduet", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/index.html");
  await expect(page.locator("#dagens-artist .dagens-navn")).toBeVisible();
  await page.locator("[data-info]").first().click();
  const vindu = page.locator(".modal-backdrop.open").last();
  await expect(vindu).toBeVisible();
  const id = await vindu.getAttribute("id");
  await sjekk(page, testInfo, "infovinduet", { inkluder: id ? `#${id}` : ".modal-backdrop.open" });
});

test("mine lister: oversikten, én liste og velgeren", async ({ page }, testInfo) => {
  await forbered(page, { rolle: "teacher" });   // læreren har dem uansett bryter
  await page.addInitScript(() => localStorage.setItem("pensum-lister", JSON.stringify({ v: 1, lister: [
    { id: "a", navn: "Uke 39", laget: 1, endret: 1, poster: [{ vis: "artist:muddy", navn: "Muddy Waters", lagt: 1 }, { vis: "artist:borte", navn: "Slettet artist", lagt: 1 }] },
  ] })));
  await apne(page, "/index.html?lister=1");
  await expect(page.locator("#modal-mine-lister")).toHaveClass(/open/);
  await sjekk(page, testInfo, "mine-lister", { inkluder: "#modal-mine-lister" });
  await page.locator("#modal-mine-lister .ml-rad").click();
  await page.locator('#modal-min-liste [data-ml="ut"]').last().click();
  await expect(page.locator("#modal-min-liste")).toHaveClass(/open/);
  await sjekk(page, testInfo, "mine-lister-liste", { inkluder: "#modal-min-liste" });
  await page.locator("#modal-min-liste button.ml-apne").first().click();
  await page.locator("#modal-detail .liste-knapp").click();
  await expect(page.locator("#modal-velg-liste")).toHaveClass(/open/);
  await sjekk(page, testInfo, "mine-lister-velger", { inkluder: "#modal-velg-liste" });
});

test("mine lister: spilleren med kø, en delt liste og timene", async ({ page }, testInfo) => {
  await falskYouTube(page.context());
  await skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, egneLister: false, fraTimene: false } });
  await skrivDok("content", "presentasjoner", { planer: { t1: { tittel: "Bluestimen", dato: "2026-11-12", laget: "2026-11-12T10:00:00.000Z", delt: true, stopp: [{ vis: "artist:muddy" }] } } });
  await forbered(page);
  await page.addInitScript(() => localStorage.setItem("pensum-lister", JSON.stringify({ v: 1, lister: [
    { id: "a", navn: "Låter", laget: 1, endret: 1, poster: [{ vis: "yt:abcdefghijk", navn: "A", lagt: 1 }, { vis: "yt:bbbbbbbbbbb", navn: "B", lagt: 1 }] },
  ] })));
  await apne(page, "/index.html?lister=1");
  await page.locator("#modal-mine-lister .ml-rad").click();
  await page.locator('#modal-min-liste [data-ml="del"]').click();
  await sjekk(page, testInfo, "del-liste", { inkluder: ".modal-melding" });
  const { hash } = new URL(await page.locator(".melding-felt").inputValue());
  await page.keyboard.press("Escape");
  await page.locator('#modal-min-liste [data-ml="spill"]').click();
  await expect(page.locator("#yt-ko-tall")).toHaveText("1 av 2");
  await sjekk(page, testInfo, "spiller-med-ko", { inkluder: "#modal-yt" });
  await page.evaluate((h) => { window.location.hash = h; }, hash);
  await expect(page.locator("#modal-delt-liste")).toHaveClass(/open/);
  await sjekk(page, testInfo, "delt-liste", { inkluder: "#modal-delt-liste" });
  await apne(page, "/index.html");
  await page.locator(".nav [data-visning]").click();
  await expect(page.locator("[data-lagre-time]")).toBeVisible();
  await sjekk(page, testInfo, "fra-timene", { inkluder: "#modal-fra-timene" });
});

test("sett og hørt: fanen, det som mangler, spilleren og haken i galleriet", async ({ page }, testInfo) => {
  await falskYouTube(page.context());
  await skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, egneLister: false } });
  await forbered(page);
  await page.addInitScript(() => localStorage.setItem("pensum-historikk", JSON.stringify({
    v: 1, sett: { "artist:muddy": Date.now(), "tiår:1950": 1 }, hort: { "yt:abcdefghijk": 1 },
  })));
  await apne(page, "/index.html?lister=1");
  await page.getByRole("tab", { name: "Sett og hørt" }).click();
  await expect(page.locator("#sh-mangler .ml-rad").first()).toBeVisible();
  await sjekk(page, testInfo, "sett-og-hort", { inkluder: "#modal-mine-lister" });
  await page.locator("#sh-mangler .ml-rad").first().click();
  await expect(page.locator("#modal-mangler")).toHaveClass(/open/);
  await sjekk(page, testInfo, "hva-mangler", { inkluder: "#modal-mangler" });
  await apne(page, "/index.html?vis=yt:abcdefghijk");
  await expect(page.locator("#modal-yt .hort-knapp")).toHaveText("Hørt");
  await sjekk(page, testInfo, "spiller-hort", { inkluder: "#modal-yt" });
  await apne(page, "/index.html?vis=artister");
  await page.locator("#sp-genre").selectOption({ label: "Blues" });
  await expect(page.locator('[data-galleri-id="muddy"] .sett-merke')).toBeVisible();
  await sjekk(page, testInfo, "galleri-med-hake", { inkluder: "#modal-artister" });
  await apne(page, "/index.html?vis=lytt");
  await page.locator("#modal-lytt").getByRole("button", { name: /Blues/ }).first().click();
  await expect(page.locator("#modal-spilleliste .hort-rad")).toBeVisible();
  await sjekk(page, testInfo, "spilleliste-hort", { inkluder: "#modal-spilleliste" });
});

test("notater: feltet på kortet og i spilleren, og fanen", async ({ page }, testInfo) => {
  await falskYouTube(page.context());
  await skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, egneLister: false } });
  await forbered(page);
  await page.addInitScript(() => localStorage.setItem("pensum-notater", JSON.stringify({ v: 1, notater: {
    "artist:muddy": { tekst: "Hvorfor Chicago?", spor: true, navn: "Muddy Waters", endret: 2 },
    "artist:borte": { tekst: "Husk", spor: false, navn: "Slettet artist", endret: 1 },
  } })));
  await apne(page, "/index.html?vis=artist:muddy");
  await expect(page.locator("#modal-detail .notat-vist")).toBeVisible();
  await sjekk(page, testInfo, "kort-med-notat", { inkluder: "#modal-detail" });
  await page.locator("#modal-detail .notat-vist").click();
  await expect(page.locator("#modal-detail textarea")).toBeFocused();
  await sjekk(page, testInfo, "kort-notatfelt", { inkluder: "#modal-detail" });
  await apne(page, "/index.html?vis=yt:abcdefghijk");
  await page.locator("#modal-yt .notat-knapp").click();
  await sjekk(page, testInfo, "spiller-notatfelt", { inkluder: "#modal-yt" });
  await apne(page, "/index.html?lister=1");
  await page.getByRole("tab", { name: "Notater" }).click();
  await expect(page.locator("#nt-spor .ml-navn")).toHaveText(["Muddy Waters"]);
  await sjekk(page, testInfo, "notater-fanen", { inkluder: "#modal-mine-lister" });
});

test("øv på lista: kortet, punktene og resultatet", async ({ page }, testInfo) => {
  await skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, egneLister: false, oving: false } });
  await skrivDok("artists", "muddy", { ...ARTISTER.muddy, punkter: ["Tok deltabluesen til Chicago"] });
  await forbered(page);
  await page.addInitScript(() => localStorage.setItem("pensum-lister", JSON.stringify({ v: 1, lister: [
    { id: "a", navn: "Blues", laget: 1, endret: 1, poster: ["artist:muddy", "artist:otis"].map((vis) => ({ vis, navn: vis, lagt: 1 })) },
  ] })));
  await apne(page, "/index.html?lister=1");
  await page.locator("#modal-mine-lister").getByRole("button", { name: /Blues/ }).click();
  await page.locator("#modal-min-liste").getByRole("button", { name: "Øv", exact: true }).click();
  await expect(page.locator("#ov-navn")).toHaveText("Muddy Waters");
  await sjekk(page, testInfo, "ov-kort", { inkluder: "#modal-ov" });
  await page.getByRole("button", { name: "Vis punktene" }).click();
  await sjekk(page, testInfo, "ov-punkter", { inkluder: "#modal-ov" });
  await page.getByRole("button", { name: "Usikker" }).click();
  await expect(page.locator("#ov-resultat")).toHaveText("Du kunne 0 av 1");
  await sjekk(page, testInfo, "ov-resultat", { inkluder: "#modal-ov" });
});

test("forslagsskjemaet", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/student.html");
  await expect(page.locator("#artist-skjema")).toBeVisible();
  await page.waitForTimeout(1500);
  await sjekk(page, testInfo, "forslagsskjemaet");
  // Kildesteget har flest felt.
  await page.locator('#artist-skjema [data-steg-knapp="4"]').click();
  await page.locator('#artist-skjema [data-legg-til="kilder"]').click();
  await sjekk(page, testInfo, "forslagsskjemaet-kilder");
});

test("slektstreet", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/tre.html");
  await expect(page.locator("#gx-stage svg").first()).toBeVisible();
  await sjekk(page, testInfo, "slektstreet");
});

test("utskriften", async ({ page }, testInfo) => {
  await forbered(page);
  await apne(page, "/utskrift.html");
  await expect(page.locator("#hefte")).not.toContainText("Laster innholdet");
  await sjekk(page, testInfo, "utskriften");
});

test("lærerens skrivebord", async ({ page }, testInfo) => {
  await forbered(page, { rolle: "teacher" });
  await loggInnSomLaerer(page);
  await expect(page.locator("#desk-body")).not.toBeEmpty();
  await page.waitForTimeout(1500);
  await sjekk(page, testInfo, "laererens-skrivebord");
});

test("quizene: lista, oppdraget, importen, quizen, sjekken og skjemaet", async ({ page }, testInfo) => {
  await forbered(page, { rolle: null });
  await leggQuiz("qklar111", FIL, { sjekket: true });
  await leggQuiz("qny11111", { ...FIL, subject: "En til" });
  await loggInnSomLaerer(page);
  await page.locator("#btn-t-inn-quizer").click();
  await expect(page.locator("#modal-quizer .qz-quiz")).toHaveCount(2);
  await sjekk(page, testInfo, "Quizene", { inkluder: "#modal-quizer" });
  await page.locator('#modal-quizer [data-qz="oppdrag"]').click();
  await expect(page.locator("#modal-quiz-oppdrag")).toHaveClass(/open/);
  await sjekk(page, testInfo, "Oppdraget", { inkluder: "#modal-quiz-oppdrag" });
  await page.locator("#qo-importer").click();
  await page.locator("#qi-tekst").fill(JSON.stringify({ quizer: [FIL, { ...FIL, subject: "Uten fasit", questions: [{ ...FIL.questions[0], solutions: [] }] }] }));
  await page.locator('[data-qi="les"]').click();
  await expect(page.locator(".qi-rad")).toHaveCount(2);
  await sjekk(page, testInfo, "Importen", { inkluder: "#modal-quiz-import" });
  await page.locator("#modal-quiz-import .modal-close").first().click();
  await page.locator("#modal-quiz-oppdrag .modal-close").first().click();
  await page.locator('[data-qz-apne="qny11111"]').click();
  await expect(page.locator(".qz-liste > li")).toHaveCount(3);
  await sjekk(page, testInfo, "Quizen", { inkluder: "#modal-quiz" });
  await page.locator('[data-qk="sjekk"]').click();
  await sjekk(page, testInfo, "Sjekken", { inkluder: "#modal-quiz" });
  await page.locator("[data-qk-rett]").click();
  await sjekk(page, testInfo, "Skjemaet for spørsmålet", { inkluder: "#modal-quiz" });
});

test("solo: lista, valget, spørsmålet, svaret og resultatet", async ({ page }, testInfo) => {
  await skrivDok("content", "synlighet", { ...INNHOLD.synlighet, student: { ...INNHOLD.synlighet.student, quiz: false } });
  const q = await leggQuiz("qapen111", FIL, { sjekket: true, apen: true });
  await skrivDok("content", "apneQuizer", { quizer: { qapen111: apenPost(q) } });
  await byggTestpakke();
  await forbered(page);
  await apne(page, "/index.html");
  await page.locator(".nav-quiz").click();
  const V = "#modal-solo", knapp = page.locator(`${V} .ov-knapper .btn.primary`);
  await expect(page.locator(".so-quiz")).toHaveCount(1);
  await sjekk(page, testInfo, "Åpne quizer", { inkluder: V });
  await page.locator(".so-quiz").click();
  await expect(knapp).toBeVisible();
  await sjekk(page, testInfo, "Valget før quizen", { inkluder: V });
  await page.locator(`${V} select`).selectOption("60");
  await knapp.click();
  await expect(page.locator(".so-spill")).toBeVisible();
  await sjekk(page, testInfo, "Spørsmålet i solo", { inkluder: V });
  await page.locator("[data-so-svar]", { hasText: "Galt en" }).click();
  await sjekk(page, testInfo, "Svaret i solo", { inkluder: V });
  await knapp.click();
  await page.locator("[data-so-svar]", { hasText: "Chess" }).click();
  await knapp.click();
  await sjekk(page, testInfo, "Tallsvaret i solo", { inkluder: V });
  await page.locator("#so-tekst").fill("1954");
  await knapp.click();
  await knapp.click();
  await expect(page.locator("#so-resultat")).toBeVisible();
  await sjekk(page, testInfo, "Resultatet i solo", { inkluder: V });
});

test("duellen: navnet, koden, spørsmålet, fasiten og resultatet", async ({ browser }, testInfo) => {
  await klargjorSpill();
  const q = await leggQuiz("qapen111", FIL, { sjekket: true, apen: true });
  const oppsett = { quiz: JSON.stringify(nyDuell({ id: q.id, tittel: q.tittel, sporsmal: duellSporsmal(q).slice(0, 1) })), tid: 10, laget: Date.now() };
  await rtdb("duell/654321", { oppsett, spillere: { a: { n: "Kari", t: 1 } } });
  const c = await browser.newContext({ viewport: { width: 375, height: 740 } }), page = await c.newPage(), page2 = await (await browser.newContext()).newPage();
  await page.goto("/quiz.html?emulator=1&duell=654321");
  await expect(page.locator("#du-bli")).toBeVisible();
  await sjekk(page, testInfo, "Duellen: bli med");
  await page2.addInitScript(() => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem("pensum-duell", '{"kode":"654321","hvem":"a","navn":"Kari"}'); } });
  await page2.goto("/quiz.html?emulator=1");
  await expect(page2.locator(".du-venter .qp-qr svg")).toBeVisible();
  await sjekk(page2, testInfo, "Duellen: koden");
  await page.locator("#du-navn").fill("Ola");
  await page.locator("#du-bli .btn").click();
  await page.locator("[data-du-svar]", { hasText: "Muddy" }).click({ timeout: 12_000 });
  await sjekk(page, testInfo, "Duellen: svart");
  await page2.locator("[data-du-svar]", { hasText: "Galt en" }).click();
  await expect(page.locator(".so-dom")).toBeVisible();
  await sjekk(page, testInfo, "Duellen: fasiten");
  await page.locator('[data-du="klar"]').click();
  await expect(page.locator("#du-resultat")).toBeVisible();
  await sjekk(page, testInfo, "Duellen: resultatet");
});

test("quiz i timen: oppsettet, koden, spørsmålet, fasiten, resultatet og mobilen", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  await klargjorSpill();
  await forbered(page, { rolle: null });
  // Lang frist: målingene mellom spørsmålet og svaret tar tid på en travel maskin.
  const lang = { ...FIL, questions: [FIL.questions[0], FIL.questions[2]].map((q) => ({ ...q, cooldown: 3 })) };
  await leggQuiz("qspill11", { ...lang, questions: lang.questions.map((q) => ({ ...q, time: 120 })) }, { sjekket: true });
  await loggInnSomLaerer(page);
  await page.locator("#btn-t-inn-quizer").click();
  await page.locator('[data-qz-apne="qspill11"]').click();
  await page.locator('[data-qk="spill"]').click();
  const V = "#modal-quiz-spill";
  await sjekk(page, testInfo, "Quizoppsettet", { inkluder: V });
  await page.locator(`${V} [data-qp="start"]`).click();
  const kode = (await page.locator(".qp-kode").textContent()).replace(/\s/g, "");
  const tom = await mobil(browser, kode, null);
  await sjekk(tom, testInfo, "Mobilen: bli med");
  const m = await mobil(browser, kode, "Kari");
  await sjekk(m, testInfo, "Mobilen: venter");
  await sjekk(page, testInfo, "Quizkoden", { inkluder: V });
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(m.locator("[data-qm-svar]")).toHaveCount(4);
  await sjekk(m, testInfo, "Mobilen: spørsmålet");
  await sjekk(page, testInfo, "Quizspørsmålet", { inkluder: V });
  await m.locator("[data-qm-svar]", { hasText: "Muddy" }).click();
  await expect(m.locator(".qm-dom")).toHaveText("Riktig");
  await sjekk(m, testInfo, "Mobilen: fasiten");
  await sjekk(page, testInfo, "Quizfasiten", { inkluder: V });
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(m.locator("#qm-tall")).toBeVisible();
  await sjekk(m, testInfo, "Mobilen: tallsvaret");
  await m.locator('[data-qm="send"]').click();
  await expect(page.locator(".qp-riktigtall")).toBeVisible();
  await page.locator(`${V} [data-qp="neste"]`).click();
  await expect(page.locator(".qp-pall")).toBeVisible();
  await sjekk(page, testInfo, "Quizresultatet", { inkluder: V });
});

test("kontrasten i alle dagsfargene", async ({ page }, testInfo) => {
  await forbered(page);
  for (const farge of FARGER) {
    await apne(page, `/index.html?farge=${farge}`);
    await expect(page.locator("#dagens-artist .dagens-navn")).toBeVisible();
    await sjekk(page, testInfo, `farge-${farge}`, { regler: ["color-contrast"] });
  }
});
