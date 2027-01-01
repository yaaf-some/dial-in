import { expect, test } from "@playwright/test";
import { cacheOf, collect, isApi, traces } from "./helpers.ts";

test("opens from the keyboard with a view transition and lives in the URL", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = document.startViewTransition.bind(document);
    const counter = { runs: 0 };
    Object.assign(window, { counter });
    document.startViewTransition = (...args) => {
      counter.runs++;
      return original(...args);
    };
  });
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "X-Ray" });
  await expect(panel).toBeHidden();
  await page.keyboard.press("x");
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/\?xray=1$/);
  const runs = () =>
    page.evaluate(
      () => (window as unknown as { counter: { runs: number } }).counter.runs,
    );
  expect(await runs()).toBe(1);
  await page.reload();
  await expect(panel).toBeVisible();
  await page.keyboard.press("x");
  await expect(panel).toBeHidden();
  await expect(page).not.toHaveURL(/xray/);
});

test("logging a shot shows PURGED, then MISS, then HIT, as the headers say", async ({
  page,
}) => {
  await page.goto("/?xray=1");
  await expect(page.getByTestId("wire-ledger")).toContainText(/HIT|MISS/);
  const reads = collect(page, "GET /api/shots");
  const writes = collect(page, "POST /api/shots");
  await page.getByRole("button", { name: "Bitter", exact: true }).click();
  await page.getByRole("button", { name: "Log this shot" }).click();
  await expect.poll(() => reads.length).toBe(2);
  const [write] = writes;
  const [first, second] = reads;
  if (!write || !first || !second) throw new Error("A response is missing.");

  expect([write, first, second].map(cacheOf)).toEqual(["PURGED", "MISS", "HIT"]);
  expect(first.headers()["server-timing"]).toContain("d1;");
  expect(second.headers()["server-timing"]).not.toContain("d1;");

  // The panel, newest first, must repeat those headers and nothing else.
  const rows = traces(page).and(page.locator('[data-route$="/api/shots"]'));
  await expect(rows.first().getByTestId("trace-cache")).toHaveText("HIT");
  const shown = await rows.getByTestId("trace-cache").allTextContents();
  expect(shown.slice(0, 3)).toEqual([second, first, write].map(cacheOf));

  await rows.first().getByRole("button").click();
  for (const name of ["server-timing", "x-dialin-trace-id", "x-dialin-pop"]) {
    await expect(rows.first()).toContainText(second.headers()[name] ?? "missing header");
  }
  await expect(page.locator("#ledger .wire-pulse")).toBeAttached();
  await expect(rows.first()).toContainText("TTFB minus edge");
});

test("the time shown is the browser's own measurement", async ({ page }) => {
  await page.goto("/?xray=1");
  await expect(page.getByTestId("wire-recipes")).toContainText("ms");
  const measured = await page.evaluate(() => {
    const entries = performance.getEntriesByType(
      "resource",
    ) as PerformanceResourceTiming[];
    const entry = entries.filter(({ name }) => name.endsWith("/api/recipes")).at(-1);
    return entry ? entry.responseStart - entry.requestStart : Number.NaN;
  });
  const text = measured < 100 ? measured.toFixed(1) : String(Math.round(measured));
  await expect(page.getByTestId("wire-recipes")).toContainText(`${text} ms`);
});

test("bypass sends the header and reads D1", async ({ page }) => {
  await page.goto("/?xray=1");
  await expect(page.getByTestId("wire-ledger")).toContainText(/HIT|MISS/);
  const next = page.waitForResponse(isApi("GET /api/shots"));
  await page.getByRole("radio", { name: "BYPASS TO D1" }).check();
  const response = await next;
  expect(response.request().headers()["x-dialin-cache-bypass"]).toBe("1");
  expect(cacheOf(response)).toBe("BYPASS");
  expect(response.headers()["server-timing"]).toContain("d1;");
  await expect(page.getByTestId("wire-ledger")).toContainText("BYPASS");

  const cached = page.waitForResponse(isApi("GET /api/shots"));
  await page.getByRole("radio", { name: "EDGE CACHE ON" }).check();
  expect((await cached).request().headers()["x-dialin-cache-bypass"]).toBeUndefined();
  await expect(page.getByTestId("wire-ledger")).toContainText("HIT");
});

test("the ring switch changes the engine that answers", async ({ page }) => {
  await page.goto("/?xray=1");
  await page.getByRole("radio", { name: "Light" }).check();
  await expect(page.getByTestId("score")).toContainText("v1-stable");
  await expect(page.getByTestId("canary-delta")).toBeHidden();

  const canary = page.waitForResponse(isApi("POST /api/evaluate"));
  await page.getByRole("radio", { name: "CANARY v2" }).check();
  const response = await canary;
  expect(response.headers()["x-dialin-ring"]).toBe("canary");
  const { evaluation } = await response.json();
  expect(evaluation.engineVersion).toBe("v2-canary");
  await expect(page.getByTestId("score")).toContainText("v2-canary");
  for (const change of evaluation.delta.changes) {
    await expect(page.getByTestId("canary-delta")).toContainText(change.v1);
  }

  const stable = page.waitForResponse(isApi("POST /api/evaluate"));
  await page.getByRole("radio", { name: "STABLE v1" }).check();
  expect((await stable).headers()["x-dialin-ring"]).toBe("stable");
  await expect(page.getByTestId("score")).toContainText("v1-stable");
});
