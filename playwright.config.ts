import { defineConfig, devices } from "@playwright/test";

const PORT = 5199;
const DATABASE_ID = "00000000-0000-4000-8000-0000000d1a11";
// A database of its own, rebuilt from the migrations on every run.
const STATE = "node_modules/.cache/dial-in-e2e";

export default defineConfig({
  testDir: "tests/e2e",
  // Every test shares one database and one edge cache, so the order has to hold.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    trace: "off",
    // For machines with a browser already on disk. Unset, Playwright uses its own.
    launchOptions: process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {},
  },
  webServer: {
    // The built page and not the dev server: the frame times below should be the real ones.
    // Any mode but production keeps the bindings on the local simulation.
    command: [
      `rm -rf ${STATE}`,
      `npx cf d1 migrations apply ${DATABASE_ID} --local --persist-to ${STATE}`,
      "npx vite build --mode e2e",
      `npx vite preview --mode e2e --port ${PORT} --strictPort`,
    ].join(" && "),
    url: `http://localhost:${PORT}/api/health`,
    env: { DIALIN_STATE_DIR: STATE },
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
