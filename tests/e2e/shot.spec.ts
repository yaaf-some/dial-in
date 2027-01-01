import { expect, test } from "@playwright/test";
import { noSidewaysScroll } from "./helpers.ts";

test("a measured shot replays beside the model", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("/");

  const shot = page.getByRole("region", { name: "Measured shots" });
  const measured = shot.getByTestId("flow-measured");
  await expect(shot.getByRole("radio", { name: "9 bar", exact: true })).toBeChecked();
  await expect(measured).toHaveText(/^\d\.\d\d$/);
  const nine = await measured.textContent();

  await shot.getByRole("radio", { name: "1 bar", exact: true }).check();
  await expect(measured).not.toHaveText(nine ?? "");

  const time = shot.getByRole("slider", { name: "Time in the shot" });
  await time.fill("99");
  await expect(shot.getByRole("table")).toContainText("At 99 seconds");

  await shot.getByRole("button", { name: "Play" }).click();
  await expect(shot.getByRole("button", { name: "Pause" })).toBeVisible();
  await shot.getByRole("button", { name: "Pause" }).click();

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await noSidewaysScroll(page);
    // The slider's handle (16 px wide) has to stand on the charts' cursor line.
    const slider = await time.boundingBox();
    const chart = await shot.locator("svg").first().boundingBox();
    expect(Math.abs((slider?.x ?? 0) + 8 - (chart?.x ?? -99))).toBeLessThanOrEqual(1);
    const span = (slider?.width ?? 0) - 16;
    expect(Math.abs(span - (chart?.width ?? -99))).toBeLessThanOrEqual(1);
    await shot.screenshot({ path: `test-results/shots/measured-${width}.png` });
  }
  expect(problems).toEqual([]);
});
