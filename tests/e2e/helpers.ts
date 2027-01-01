import { expect, type Page, type Response } from "@playwright/test";

export const isApi = (route: string) => (response: Response) =>
  `${response.request().method()} ${new URL(response.url()).pathname}` === route;

/** Records every response for one route, in order of arrival. */
export function collect(page: Page, route: string) {
  const seen: Response[] = [];
  page.on("response", (response) => {
    if (isApi(route)(response)) seen.push(response);
  });
  return seen;
}

export const cacheOf = (response: Response) => response.headers()["x-dialin-cache"];

export const traces = (page: Page) => page.getByTestId("trace");

export const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);

export const markerAt = (page: Page) =>
  page.getByTestId("compass-marker").getAttribute("transform");

/** The needle is a spring. Waits until two looks in a row agree. */
export async function restingMarker(page: Page) {
  let last: string | null = null;
  await expect
    .poll(async () => {
      const before = last;
      last = await markerAt(page);
      return last !== null && last === before;
    })
    .toBe(true);
  return last;
}
