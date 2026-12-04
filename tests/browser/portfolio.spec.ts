import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import type { Snapshot } from "../../src/lib/types";
import { modelTopics, storyProjects } from "../../src/lib/story";
const fallback = JSON.parse(
  readFileSync("src/content/fallback.json", "utf8"),
) as Snapshot;
test.beforeEach(async ({ page }) => {
  await page.route(
    "https://dopakyjcuasdjxzubwyy.supabase.co/rest/v1/**",
    async (route) => {
      const table = new URL(route.request().url()).pathname
        .split("/")
        .at(-1) as keyof typeof fallback.content;
      await route.fulfill({
        json: fallback.content[table],
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    },
  );
  await page.route(
    "https://dopakyjcuasdjxzubwyy.supabase.co/functions/v1/analytics",
    (route) =>
      route.fulfill({
        status: 204,
        headers: { "Access-Control-Allow-Origin": "*" },
      }),
  );
});
const previewUrl = (process.env.PORTFOLIO_PREVIEW_URL || "http://127.0.0.1:4173/").replace(/\/?$/, "/");
const previewOrigin = new URL(previewUrl).origin;
const expectedTitle = "Making intelligence work in the real world.";

const scrollTo = (page: import("@playwright/test").Page, selector: string, offset = 0) =>
  page.locator(selector).first().evaluate((el, off) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY + off), offset);

test("desktop project, deep link and CV flows", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(expectedTitle);
  // The preloader hands over to the page.
  await expect(page.locator("[data-preloader]")).toBeHidden({ timeout: 10000 });
  await expect(page.locator("html")).not.toHaveClass(/is-loading/);
  await page.getByRole("link", { name: /Explore my work/ }).click();
  await expect.poll(() => page.evaluate(() => document.querySelector("#projects")!.getBoundingClientRect().top), { timeout: 8000 }).toBeLessThan(200);
  await page.getByRole("link", { name: /A more natural way to find a car/ }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("heading", { name: "The approach" })).toBeVisible();
  await expect(page).toHaveURL(/#work\/automall-ai-search$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  // The header tucks away while scrolling down and comes back on the way up.
  await page.mouse.wheel(0, -600);
  await expect(page.locator("html")).not.toHaveClass(/is-hidden-header/);
  // One look for everyone: the dusk palette, whatever the system prefers.
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const cv = await page.request.get(new URL("resume.pdf", previewUrl).href);
  expect(cv.status()).toBe(200);
  expect(cv.headers()["content-type"]).toContain("pdf");
  await page.goto("./#work/automall-ai-search");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close project details" }).click();
  await page.getByText("Privacy & analytics", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Privacy, by design." })).toBeVisible();
  expect(errors).toEqual([]);
});

test("mobile and tablet: no overflow, keyboard navigation and menu", async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  const menu = page.getByRole("button", { name: "Open navigation menu", exact: true });
  await menu.click();
  await expect(page.locator("#main-nav")).toHaveClass(/is-open/);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await page.locator("#main-nav").getByRole("link", { name: "Work", exact: true }).click();
  await expect(page.locator("#main-nav")).not.toHaveClass(/is-open/);
});

test("WCAG checks on desktop, mobile, both system schemes and open dialog", async ({ page }) => {
  for (const [width, scheme] of [
    [1440, "light"],
    [1440, "dark"],
    [390, "light"],
    [390, "dark"],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./");
    await expect(page.locator("[data-preloader]")).toBeHidden({ timeout: 10000 });
    // Let the intro finish fading the header in before measuring contrast.
    await expect(page.locator(".site-header")).toHaveCSS("opacity", "1");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  }
  await page.goto("./#work/automall-ai-search");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
});

test("static content works without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(previewUrl);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(expectedTitle);
  await expect(page.locator("[data-preloader]")).toBeHidden();
  await expect(page.getByRole("link", { name: "Visit Automall", exact: false })).toBeVisible();
  expect(await page.locator(".work-card").count()).toBe(fallback.content.projects.length);
  for (const id of ["experience", "skills", "projects", "impact", "contact"]) await expect(page.locator(`#${id}`)).toBeAttached();
  await context.close();
});

test("one WebGL stage goes live behind the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  // On a software renderer (as in CI) the stage waits for the visitor to move.
  await expect(page.locator("[data-preloader]")).toBeHidden({ timeout: 10000 });
  await page.mouse.move(400, 300);
  const stage = page.locator("canvas[data-stage]");
  await expect(stage).toHaveClass(/is-live/, { timeout: 30000 });
  await expect(page.locator("html")).toHaveClass(/has-gl/);
  expect(await page.locator("canvas[data-stage]").count()).toBe(1);
  // The canvas never takes pointer events from the page.
  expect(await stage.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  expect(errors).toEqual([]);
});

test("reduced motion: no smooth scroller, the stage holds still, counters land on their figures", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(previewUrl);
  await expect(page.locator("[data-preloader]")).toBeHidden({ timeout: 10000 });
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
  const counts = page.locator("[data-count]");
  const n = await counts.count();
  for (let i = 0; i < n; i++) {
    const el = counts.nth(i);
    const final = Number(await el.getAttribute("data-count"));
    const text = (await el.textContent()) ?? "";
    expect(Number(text.replace(/[^0-9.]/g, ""))).toBeCloseTo(final, 0);
  }
  // On narrow and reduced-motion views the work gallery is not pinned.
  expect(await page.locator(".pin-spacer").count()).toBe(0);
  await context.close();
});

test("journey: scrolling flies BLR to DEL to DXB and back to SAP, counting the years", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./");
  await expect(page.locator("[data-preloader]")).toBeHidden({ timeout: 10000 });
  const year = page.locator("[data-journey-year]");
  const stops = page.locator("[data-journey] [data-stop]");
  expect(await stops.count()).toBeGreaterThanOrEqual(3);
  await scrollTo(page, "[data-journey] [data-stop]");
  await expect.poll(async () => Number(await year.textContent())).toBe(2015);
  await scrollTo(page, "[data-journey] [data-stop]:last-of-type", -200);
  await expect.poll(async () => Number(await year.textContent()), { timeout: 8000 }).toBeGreaterThanOrEqual(2025);
  await expect(page.locator("[data-journey] [data-route].is-on")).toHaveCount(await page.locator("[data-journey] [data-route]").count());
});

test("the model: topics light up their skills, and skills open the work behind them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./");
  const topics = page.locator(".topic[data-topic]");
  expect(await topics.count()).toBe(modelTopics(fallback.content).length);
  await scrollTo(page, "#skills");
  await topics.first().click();
  await expect(topics.first()).toHaveAttribute("aria-pressed", "true");
  const detail = page.locator("[data-model-detail]");
  await expect(detail.locator("li").first()).toBeVisible();
  const work = detail.locator("a[data-project]").first();
  await expect(work).toBeVisible();
  await work.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await topics.first().click();
  await expect(topics.first()).toHaveAttribute("aria-pressed", "false");
});

test("work gallery pins and travels sideways on a laptop, and scrolls natively on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./");
  await expect(page.locator("[data-preloader]")).toBeHidden({ timeout: 10000 });
  await expect(page.locator(".pin-spacer")).toHaveCount(1);
  const status = page.locator("[data-work-position]");
  const total = String(storyProjects(fallback.content).length).padStart(2, "0");
  await scrollTo(page, "#projects", 10);
  await expect(status).toContainText(`01 / ${total}`);
  const spacer = await page.locator(".pin-spacer").evaluate((el) => el.getBoundingClientRect().top + scrollY + el.clientHeight);
  await page.evaluate((y) => window.scrollTo(0, y - innerHeight - 5), spacer);
  await expect(status).toContainText(`${total} / ${total}`, { timeout: 8000 });
  await expect.poll(() => page.locator("[data-work-rail]").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41), { timeout: 8000 }).toBeLessThan(-500);
  // The heading stays on screen while the rail travels.
  const head = await page.locator("#work-heading").boundingBox();
  expect(head && head.x >= 0 && head.x < 200).toBeTruthy();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  const track = page.locator("[data-work-track]");
  await track.evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
  await expect(status).toContainText(`${total} / ${total}`);
});

test("results arrive on the board with the reported figures and open their notes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./");
  await scrollTo(page, "[data-board]", -200);
  const rows = page.locator(".arrival");
  expect(await rows.count()).toBeGreaterThanOrEqual(1);
  await expect(rows.first()).toBeVisible();
  await expect.poll(async () => Number(await rows.first().evaluate((el) => getComputedStyle(el).opacity)), { timeout: 8000 }).toBeGreaterThan(0.95);
  await expect(rows.first().locator(".metric")).toContainText(/\d/);
  await rows.first().locator("h3 a").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("contact links and conversation starters", async ({ page }) => {
  await page.goto("./");
  const email = page.locator(".contact-email");
  await expect(email).toHaveAttribute("href", /^mailto:/);
  const starters = page.locator(".starter");
  await expect(starters).toHaveCount(3);
  await expect(starters.first()).toHaveAttribute("href", /^mailto:.*\?subject=I%20have%20an%20AI%20idea$/);
  const socials = page.locator(".socials a");
  expect(await socials.count()).toBeGreaterThan(0);
  for (const a of await socials.all()) await expect(a).toHaveAttribute("rel", /noopener/);
});

test("all local assets load and no third-party resources are requested", async ({
  page,
}) => {
  const failed: string[] = [];
  const remote: string[] = [];
  page.on("response", (res) => {
    if (res.status() >= 400) failed.push(res.url());
  });
  page.on("request", (req) => {
    if (
      !req.url().startsWith(previewOrigin + "/") &&
      !req.url().startsWith("https://dopakyjcuasdjxzubwyy.supabase.co/")
    )
      remote.push(req.url());
  });
  await page.goto("./");
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#contact").scrollIntoViewIfNeeded();
  expect(failed).toEqual([]);
  expect(remote).toEqual([]);
});
// These scenarios run against a build using the fake public test project config.
// No real Supabase data or privileged key is used. The default build skips them.
test("configured content: live edits, empty collections, errors and paused database", async ({
  page,
}) => {
  test.skip(
    !process.env.PORTFOLIO_TEST_REMOTE,
    "Requires a configured test build",
  );
  let mode = "live";
  await page.route("https://example.supabase.co/rest/v1/**", async (route) => {
    if (mode === "paused")
      return route.fulfill({
        status: 503,
        body: "unavailable",
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    const table = new URL(route.request().url()).pathname
      .split("/")
      .at(-1) as keyof typeof fallback.content;
    const c = structuredClone(fallback.content);
    c.profile[0].title = "Updated through Supabase";
    if (mode === "empty") {
      c.projects = [];
      c.project_links = [];
    }
    await route.fulfill({
      json: c[table],
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.goto("./");
  await expect(
    page.getByText("Updated through Supabase", { exact: true }),
  ).toBeVisible();
  mode = "empty";
  await page.reload();
  await expect(page.locator(".work-card")).toHaveCount(0);
  await expect(
    page.getByText("Selected work is being updated.", { exact: false }),
  ).toBeVisible();
  mode = "paused";
  await page.reload();
  await expect(page.locator(".work-card")).toHaveCount(fallback.content.projects.length);
  await expect(
    page.getByRole("status").filter({ hasText: "Showing a saved portfolio" }),
  ).toBeVisible();
});
test("configured analytics respects DNT and never delays a link", async ({
  browser,
}) => {
  test.skip(
    !process.env.PORTFOLIO_TEST_REMOTE,
    "Requires a configured test build",
  );
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "doNotTrack", { value: "1" });
  });
  const page = await context.newPage();
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/functions/v1/analytics")) requests++;
  });
  await page.route("https://example.supabase.co/rest/v1/**", (r) => r.abort());
  await page.goto(previewUrl);
  await page.getByRole("link", { name: /Explore my work/ }).click();
  await expect(page.locator('html')).not.toHaveClass(/is-screen-jump/); // let the chapter jump land
  expect(requests).toBe(0);
  await context.close();
});

test('the plane lands in a 3D city that visitors can fly, then hand back to the conversation', async ({page}) => {
  // Real cities in a software renderer, plus a 3-second launch count, take a while in CI.
  // Game time advances at most 0.05s per frame, so at a few frames a second the count
  // alone can take 20 seconds or more of wall time.
  test.setTimeout(180000);
  for (const width of [390, 1440]) {
    await page.setViewportSize({width, height:900});
    await page.goto('./');
    const sky = page.locator('[data-sky]');
    await sky.scrollIntoViewIfNeeded();
    await expect(sky).toHaveClass(/is-ready|is-unsupported/, {timeout: 30000});
    if (await sky.evaluate(el => el.classList.contains('is-unsupported'))) {
      // Without WebGL the conversation still works over a painted sky.
      await expect(page.locator('.contact-email')).toBeVisible();
      await expect(page.locator('.starter')).toHaveCount(3);
      continue;
    }
    await expect(page.locator('.sky-credit')).toContainText('OpenStreetMap');
    const starters = page.locator('.starter');
    await expect(starters).toHaveCount(3);
    await expect(starters.first()).toHaveAttribute('href', /^mailto:.*\?subject=I%20have%20an%20AI%20idea$/);
    await page.getByRole('button', {name:/Bengaluru/}).click();
    await expect(page.getByRole('button', {name:/Bengaluru/})).toHaveAttribute('aria-pressed', 'true');
    await expect(sky).toHaveAttribute('data-city', 'bengaluru');
    await expect(sky).not.toHaveClass(/is-loading/, {timeout: 30000});
    await page.getByRole('button', {name:/Take the controls/}).click();
    await expect(page.locator('html')).toHaveClass(/is-flying/);
    await expect(page.locator('.sky-hud')).toBeVisible();
    await expect(page.locator('[data-sky-status]')).toContainText('You have the controls');
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(400);
    await page.keyboard.up('ArrowLeft');
    await expect.poll(async () => Number(await page.locator('[data-hud="score"]').textContent()), {timeout: 60000}).toBeGreaterThan(0);
    // Holding Space fires the booster.
    await page.keyboard.down(' ');
    await expect(sky).toHaveClass(/is-boosting/);
    await page.keyboard.up(' ');
    // The game is a game: no captions pop up over the flight.
    await expect(page.locator('.sky-toast')).toHaveCount(0);
    await page.screenshot({path:`test-results/sky-${width}.png`});
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveClass(/is-flying/);
    await expect(page.locator('.contact-email')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});


test("touch-size screens get scroll choreography even when WebGL is unavailable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
      if (kind.startsWith("webgl")) return null;
      return Reflect.apply(getContext, this, [kind, ...args]);
    } as typeof getContext;
  });
  await page.goto("./");
  const root = page.locator("html");
  const hero = page.locator(".hero-orbit-fallback");
  const initial = await hero.evaluate((el) => getComputedStyle(el).transform);
  await page.evaluate(() => window.scrollTo({top: 390, behavior: "instant"}));
  await expect(root).toHaveAttribute("data-motion", "running");
  await expect.poll(() => hero.evaluate((el) => getComputedStyle(el).transform)).not.toBe(initial);

  const heading = page.locator("#about-heading");
  const line = heading.locator(".line-inner").first();
  const position = (distance: number) => heading.evaluate((el, fraction) => {
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - innerHeight * fraction, behavior: "instant" });
  }, distance);
  await position(0.83);
  await expect.poll(() => line.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42)).toBeGreaterThan(2);
  const held = await line.evaluate((el) => getComputedStyle(el).transform);
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }));
  await expect(line).toHaveCSS("transform", held);
  await position(0.50);
  await expect.poll(() => line.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42)).toBe(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(root).toHaveAttribute("data-motion", "paused");
  await expect(line).toHaveCSS("transform", "none");
});

test("the masthead leaves a short Mac-sized hero unobstructed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 635 });
  await page.goto("./");
  const layout = await page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    return { masthead: box(".site-header").bottom, title: box("#hero-heading").top, actions: box(".hero-actions").bottom, height: innerHeight };
  });
  expect(layout.title).toBeGreaterThan(layout.masthead + 15);
  expect(layout.actions).toBeLessThan(layout.height);
  await page.getByRole("link", { name: "Scroll to reveal" }).click();
  await expect.poll(() => page.locator(".hero-pin").evaluate(el => Number(el.style.getPropertyValue("--orbit-rise")))).toBeGreaterThan(.45);
});

test("work art is distinct and the mobile rail changes its depth pose", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const art = page.locator(".work-cinema");
  const images = await art.evaluateAll(els => els.map(x => x.innerHTML));
  expect(images.length).toBe(storyProjects(fallback.content).length);
  expect(new Set(images).size).toBe(images.length);
  await scrollTo(page, "#projects");
  const card = page.locator(".work-media").nth(1);
  const value = () => card.evaluate(el => el.style.getPropertyValue("--work-turn"));
  const track = page.locator("[data-work-track]");
  await track.evaluate(el => el.scrollTo({left:300,behavior:"instant"}));
  await expect.poll(value).not.toBe("");
  const earlier = await value();
  await track.evaluate(el => el.scrollTo({left:600,behavior:"instant"}));
  await expect.poll(value).not.toBe(earlier);
});

test("passport opens and the next page reveals another credential", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./#education");
  const passport = page.locator("[data-passport]");
  await expect(passport).toHaveAttribute("data-passport-active", "");
  const angle = () => passport.evaluate(el => parseFloat(el.style.getPropertyValue("--ep-cover-angle")));
  await page.getByRole("button", { name: "Next passport page" }).click();
  await expect.poll(angle).toBeLessThan(-100);
  const current = page.locator("[data-passport-visible]");
  const previous = await current.innerText();
  await page.getByRole("button", { name: "Next passport page" }).click();
  await expect.poll(() => current.innerText()).not.toEqual(previous);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(passport).not.toHaveAttribute("data-passport-active", "");
  await expect(page.getByText("BTech · Electronics & Communication", { exact: true })).toBeVisible();
});
