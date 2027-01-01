import { expect, it } from "vitest";
import { pushRecent } from "./ring-buffer.ts";

it("keeps the newest ten, newest first, without changing its input", () => {
  let items: number[] = [];
  const first = items;
  for (let i = 1; i <= 12; i++) items = pushRecent(items, i);
  expect(items).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  expect(first).toEqual([]);
});
