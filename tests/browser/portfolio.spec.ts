import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import type { Snapshot } from "../../src/lib/types";

const fallback = JSON.parse(readFileSync("src/content/fallback.json", "utf8")) as Snapshot;
const SUPABASE = "https://dopakyjcuasdjxzubwyy.supabase.co";

test.beforeEach(async ({ page }) => {
  await page.route(`${SUPABASE}/rest/v1/**`, async (route) => {
    const table = new URL(route.request().url()).pathname.split("/").at(-1) as keyof typeof fallback.content;
    await route.fulfill({ json: fallback.content[table], headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await page.route(`${SUPABASE}/functions/v1/analytics`, (route) =>
    route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } }),
  );
});

const previewUrl = (process.env.PORTFOLIO_PREVIEW_URL || "http://127.0.0.1:4173/").replace(/\/?$/, "/");
const previewOrigin = new URL(previewUrl).origin;
const title = /From here\s*to what's next\./;

/** Wakes the heavy layers the way a visitor would, by moving the pointer. */
const wake = (page: Page) => page.mouse.move(200, 200);
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("the film opens on its title, the CV downloads and a case study deep link opens", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  // The header never sits over the title.
  const [hdr, h1] = await Promise.all([page.locator(".site-header").boundingBox(), page.locator("#film-h").boundingBox()]);
  expect(h1!.y).toBeGreaterThanOrEqual(hdr!.y + hdr!.height);
  await wake(page);
  await expect(page.locator(".film")).toHaveClass(/is-live/, { timeout: 15000 });
  const cv = await page.request.get(new URL("resume.pdf", previewUrl).href);
  expect(cv.status()).toBe(200);
  expect(cv.headers()["content-type"]).toContain("pdf");
  await page.goto("./#work/automall-ai-search");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close project details" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(errors).toEqual([]);
});

test("every section is in the page, with no sideways overflow at any width", async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./");
    for (const id of ["departures", "controls", "cabin", "work", "hold", "arrivals", "notes", "passport", "contact", "credits"])
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    expect(await noOverflow(page)).toBe(true);
  }
});

test("phone: skip link, menu and the belt's case study", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  const menu = page.getByRole("button", { name: "Open navigation menu", exact: true });
  await menu.click();
  await expect(page.getByRole("button", { name: "Close navigation menu", exact: true })).toHaveAttribute("aria-expanded", "true");
  await page.locator('#main-nav a[href="#work"]').click();
  await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector("#work")!.getBoundingClientRect().top)), { timeout: 10000 }).toBeLessThan(120);
  // on a phone the suitcase opens as you scroll; the dot jumps to where its story is readable
  await page.getByRole("button", { name: /^Case 1:/ }).click();
  await page.locator(".case:not([inert]) .case-open").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(/#work\/[a-z0-9-]+$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("belt controls step through the case studies", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./#work");
  await wake(page);
  const count = page.locator(".belt-count");
  const total = Number(await page.locator("#work").getAttribute("data-cases"));
  await expect(count).toHaveText(`1 of ${total}`);
  await page.getByRole("button", { name: "Next case study" }).click();
  await expect(count).toHaveText(`2 of ${total}`, { timeout: 10000 });
  await page.getByRole("button", { name: "Previous case study" }).click();
  await expect(count).toHaveText(`1 of ${total}`, { timeout: 10000 });
});

test("arrivals board, notes and contact read as real text and links", async ({ page }) => {
  await page.goto("./");
  const arrivals = page.locator("#arrivals");
  for (const exp of fallback.content.experiences ?? []) await expect(arrivals).toContainText(exp.company);
  await expect(page.locator("#notes h3").first()).toHaveText("Notes from the road");
  const contact = page.locator("#contact");
  await expect(contact.getByRole("heading", { level: 2 })).toContainText("What could we");
  await expect(contact.locator('a[href^="mailto:"]').first()).toBeAttached();
  await expect(contact.locator("a[download]")).toHaveAttribute("href", /resume\.pdf$/);
});

test("the passport turns with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./#passport");
  await wake(page);
  const count = page.locator(".pp-count");
  await expect(count).toHaveText("Closed", { timeout: 10000 });
  // A software renderer can hold the first frames for seconds while shaders compile.
  await expect(page.locator("#passport")).toHaveClass(/pp-live/, { timeout: 20000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  await page.getByRole("button", { name: "Next spread" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(count).toHaveText("Spread 1 of 3", { timeout: 10000 });
  await page.keyboard.press("ArrowLeft");
  await expect(count).toHaveText("Closed", { timeout: 10000 });
});

test("WCAG checks on desktop, phone and the open dialog", async ({ page }) => {
  const check = async () => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  };
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./");
    await check();
  }
  await page.goto("./#work/automall-ai-search");
  await expect(page.getByRole("dialog")).toBeVisible();
  await check();
});

test("without JavaScript the page still loads its static styles", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(previewUrl);
  const css = await page.request.get(new URL("noscript.css", previewUrl).href);
  expect(css.status()).toBe(200);
  expect(await page.locator("noscript").count()).toBeGreaterThan(0);
  await context.close();
});

for (const mode of ["reduced motion", "no WebGL"] as const) {
  test(`${mode}: a still film that tells every chapter`, async ({ browser }) => {
    const context = await browser.newContext(mode === "reduced motion" ? { reducedMotion: "reduce" } : {});
    const page = await context.newPage();
    await page.route(`${SUPABASE}/**`, (r) => r.abort());
    await page.goto(previewUrl + (mode === "no WebGL" ? "?nogl" : ""));
    await expect(page.locator("html")).toHaveClass(mode === "reduced motion" ? /\bstill\b/ : /\bno-gl\b/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.mouse.move(200, 200);
    // Every passport spread is in the page at once, and the film's canvas never shows.
    await expect(page.locator(".pp-spread:visible")).toHaveCount(4, { timeout: 10000 });
    await expect(page.locator(".film canvas")).toBeHidden();
    expect(await noOverflow(page)).toBe(true);
    await context.close();
  });
}

test("all local assets load and no third-party resources are requested", async ({ page }) => {
  const failed: string[] = [];
  const remote: string[] = [];
  page.on("response", (res) => { if (res.status() >= 400) failed.push(res.url()); });
  page.on("request", (req) => {
    const url = req.url();
    // The game's live sky asks Open-Meteo for the city's weather (named in the privacy page).
    const weather = url.startsWith("https://api.open-meteo.com/v1/forecast?");
    if (!url.startsWith(previewOrigin + "/") && !url.startsWith(SUPABASE + "/") && !weather && !url.startsWith("data:") && !url.startsWith("blob:")) remote.push(url);
  });
  await page.goto("./");
  await wake(page);
  await page.evaluate(() => document.fonts.ready);
  for (const id of ["#work", "#passport", "#contact", "#credits"]) {
    await page.locator(id).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
  }
  expect(failed).toEqual([]);
  expect(remote).toEqual([]);
});

test("the captain's head stays on his shoulders: touch scrolling, redraws at rest and a tap", async ({ browser }) => {
  test.setTimeout(180000);
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.route(`${SUPABASE}/**`, (r) => r.abort());
  await page.goto(previewUrl + "?probe");
  await page.touchscreen.tap(200, 700);
  const angles = () => page.evaluate(() => (window as unknown as { __head?: { angles: number[] } }).__head?.angles ?? []);
  /** q runs 0..1 through the flight deck. */
  const to = (q: number) => page.evaluate((q) => {
    const f = document.getElementById("departures")!;
    scrollTo({ top: f.offsetTop + ((865 + 470 * q) / 1335) * (f.offsetHeight - innerHeight), behavior: "instant" });
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, q);
  await to(0.1);
  await expect.poll(async () => { await to(0.1 + Math.random() * 0.01); return (await angles()).length; }, { timeout: 30000 }).toBeGreaterThan(0);
  for (const [a, b] of [[0.1, 1], [1, 0.1], [0.1, 1]]) for (let i = 0; i <= 14; i++) await to(a + ((b - a) * i) / 14);
  // He has turned and holds still; every redraw must land on the same pose.
  const from = (await angles()).length;
  for (let i = 0; i < 60; i++) await to(i % 2 ? 0.985 : 1);
  await page.touchscreen.tap(130, 210);
  await page.waitForTimeout(1500);
  const all = await angles(), rest = all.slice(from + 1);
  expect(rest.length).toBeGreaterThan(40);
  expect(Math.max(...all.map(Math.abs))).toBeLessThan(26);
  expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(0.5);
  await context.close();
});
