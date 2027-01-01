import { expect, test } from "@playwright/test";
import { isApi, noSidewaysScroll, restingMarker, traces } from "./helpers.ts";

test("the bench works on first load, without errors or movement", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.addInitScript(() => {
    Object.assign(window, { shift: 0 });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) {
        (window as unknown as { shift: number }).shift += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/");

  await expect(page.getByRole("radio", { name: "51 mm" })).toBeChecked();
  for (const name of ["Dose", "Yield", "Time", "Temperature"]) {
    await expect(page.getByRole("slider", { name, exact: true })).toBeInViewport();
  }
  await expect(page.getByRole("img", { name: /^Extraction compass/ })).toBeInViewport();
  await expect(page.getByTestId("score")).toContainText("100");
  await expect(page.locator("#recipes li")).toHaveCount(6);
  await expect(page.locator("#ledger li")).toHaveCount(8);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const shift = await page.evaluate(() => (window as unknown as { shift: number }).shift);
  console.log(`cumulative layout shift on load: ${shift.toFixed(4)}`);
  expect(shift).toBeLessThan(0.02);
  expect(problems).toEqual([]);
});

test("slow answers land in the space kept for them", async ({ page }) => {
  await page.route("**/api/*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  const heights = () =>
    page.evaluate(() =>
      ["recipes", "ledger"].map((id) => document.getElementById(id)?.offsetHeight ?? 0),
    );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.locator("#recipes")).toBeAttached();
    const before = await heights();
    await expect(page.locator("#recipes li")).toHaveCount(6);
    await expect(page.locator("#ledger li").first()).toBeVisible();
    const [recipes = 0] = await heights();
    // The log grows with its rows, so only the fixed six recipes are held to the pixel.
    expect(Math.abs(recipes - (before[0] ?? 0))).toBeLessThan(30);
  }
});

test("a slider moves the needle and the server gives the verdict", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("score")).toContainText("100");
  const before = await restingMarker(page);
  const answer = page.waitForResponse(isApi("POST /api/evaluate"));
  const time = page.getByRole("slider", { name: "Time", exact: true });
  await time.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowLeft");
  await expect(time).toHaveAttribute("aria-valuetext", "18 s");
  expect(await restingMarker(page)).not.toBe(before);

  const response = await answer;
  expect(response.request().postDataJSON()).toMatchObject({ timeS: 18 });
  const { evaluation } = await response.json();
  await expect(page.getByTestId("score")).toContainText(String(evaluation.score));
  await expect(page.getByTestId("advice")).toHaveText(evaluation.advice.summary);
});

test("a method and a recipe load their own numbers", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "AeroPress" }).check();
  await expect(page.getByRole("slider", { name: "Water", exact: true })).toHaveValue(
    "220",
  );
  await expect(page.getByTestId("ratio")).toHaveText("1:14.7");

  const recipe = page.getByRole("button", { name: /^Bright Side/ });
  await recipe.click();
  await expect(recipe).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("radio", { name: "58 mm" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect(page.getByTestId("ratio")).toHaveText("1:2.32");
});

test("failures are told in plain words", async ({ page }) => {
  // Only the failure is staged, in the test. The app itself has no such switch.
  const fail = (status: number, code: string, headers = {}) => ({
    status,
    headers,
    json: { error: { code, message: "Logging shots is paused right now." } },
  });
  await page.route("**/api/recipes", (route) => route.fulfill(fail(500, "internal")));
  await page.route("**/api/evaluate", (route) =>
    route.fulfill(fail(429, "rate_limited", { "Retry-After": "60" })),
  );
  await page.route("**/api/shots", (route) =>
    route.request().method() === "POST"
      ? route.fulfill(fail(503, "writes_disabled"))
      : route.fulfill({ json: { shots: [] } }),
  );
  await page.goto("/?xray=1");
  await expect(page.getByText("The server takes more in 60 seconds.")).toBeVisible();
  await expect(page.getByText("Could not load the recipes.")).toBeVisible();
  await expect(page.getByText("Nothing logged yet.")).toBeVisible();
  // These replies carry no telemetry, and the panel must say so.
  await expect(page.getByTestId("wire-ledger")).toContainText("cache unavailable");
  await page.getByRole("button", { name: "Sour", exact: true }).click();
  await page.getByRole("button", { name: "Log this shot" }).click();
  await expect(page.getByText("Logging is switched off right now.")).toBeVisible();

  await page.unroute("**/api/recipes");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#recipes li")).toHaveCount(6);
});

test("dragging stays smooth", async ({ page }) => {
  await page.goto("/");
  const slider = page.getByRole("slider", { name: "Time", exact: true });
  const box = await slider.boundingBox();
  if (!box) throw new Error("The time slider is not on the page.");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.33, y);
  await page.mouse.down();
  await page.evaluate(() => {
    const frames: number[] = [];
    let last = performance.now();
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const moves = { count: 0 };
    const marker = document.querySelector("[data-testid=compass-marker]");
    if (marker) {
      new MutationObserver(() => moves.count++).observe(marker, { attributes: true });
    }
    Object.assign(window, { frames, moves });
  });
  const start = Date.now();
  while (Date.now() - start < 2000) {
    const t = (Date.now() - start) / 2000;
    await page.mouse.move(box.x + box.width * (0.5 + 0.4 * Math.sin(t * 12)), y);
  }
  const { frames, moves } = await page.evaluate(() => {
    const seen = window as unknown as { frames: number[]; moves: { count: number } };
    return { frames: seen.frames.slice(1), moves: seen.moves.count };
  });
  await page.mouse.up();
  const sorted = frames.toSorted((a, b) => a - b);
  const at = (q: number) => sorted[Math.floor((sorted.length - 1) * q)] ?? Number.NaN;
  console.log(
    `drag: ${frames.length} frames, needle redrawn ${moves} times, ` +
      `median ${at(0.5).toFixed(1)} ms, p95 ${at(0.95).toFixed(1)} ms, max ${at(1).toFixed(1)} ms`,
  );
  expect(moves).toBeGreaterThan(20);
  expect(at(0.5)).toBeLessThan(34);
  expect(at(0.95)).toBeLessThan(100);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("pull, taste and log a shot", async ({ page }) => {
    await page.goto("/?xray=1");
    await noSidewaysScroll(page);
    await page.getByRole("button", { name: "More dose" }).tap();
    await expect(page.getByRole("slider", { name: "Dose" })).toHaveValue("15.1");
    await page.getByRole("button", { name: "Close" }).tap();
    await page.getByRole("button", { name: "Balanced", exact: true }).tap();
    await page.getByRole("button", { name: "Log this shot" }).tap();
    await expect(page.getByText("Logged. It is the first line")).toBeVisible();
    await expect(page.locator("#ledger li").first()).toContainText("15.1 g to 31 g");
    await noSidewaysScroll(page);

    const small = await page.evaluate(() =>
      [...document.querySelectorAll("button, label:has(input), input[type=range]")]
        .filter((element) => element.getBoundingClientRect().height < 44)
        .map((element) => element.outerHTML.slice(0, 80)),
    );
    expect(small).toEqual([]);
  });

  test("fits 360 px in both modes", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    await expect(page.locator("#ledger li").first()).toBeVisible();
    await noSidewaysScroll(page);
    await page.getByRole("button", { name: "[ X-RAY ]" }).tap();
    await expect(traces(page).first()).toBeVisible();
    await noSidewaysScroll(page);
  });
});
