import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("answers from the Workers runtime", async () => {
  const res = await exports.default.fetch("https://dialin.test/api/health");
  expect(res.status).toBe(200);
});
