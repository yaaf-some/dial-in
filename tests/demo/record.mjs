// Records docs/demo.gif from the real app on a local Worker, in real time: node tests/demo/record.mjs
// Needs ffmpeg and a Chromium. CHROMIUM_PATH names one that is already on disk.
// Nothing is staged: every status, time and score in the picture came from a response.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const OUTPUT = `${ROOT}docs/demo.gif`;
const STATE = "node_modules/.cache/dial-in-demo";
const FRAMES = `${ROOT}node_modules/.cache/dial-in-demo-frames`;
const DATABASE_ID = "00000000-0000-4000-8000-0000000d1a11";
const PORT = 5198;
const URL_ROOT = `http://localhost:${PORT}`;
const VIEWPORT = { width: 1200, height: 860 };
const FPS = 20;

// A database and a cache of its own, so the recording never touches the one you develop on.
async function startWorker() {
  for (const dir of [`${ROOT}${STATE}`, FRAMES])
    rmSync(dir, { recursive: true, force: true });
  mkdirSync(FRAMES, { recursive: true });
  const migrate = ["cf", "d1", "migrations", "apply", DATABASE_ID, "--local"];
  execFileSync("npx", [...migrate, "--persist-to", STATE], { cwd: ROOT });
  const server = spawn("npx", ["cf", "dev", "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    env: { ...process.env, DIALIN_STATE_DIR: STATE },
    // Errors stay visible: Vite refuses to start twice for one project.
    stdio: ["ignore", "ignore", "inherit"],
    detached: true,
  });
  for (let i = 0; i < 120 && server.exitCode === null; i++) {
    const health = await fetch(`${URL_ROOT}/api/health`).catch(() => null);
    if (health?.ok) return server;
    await sleep(250);
  }
  if (server.exitCode === null) process.kill(-server.pid);
  throw new Error("The local Worker did not start.");
}

/** Screenshots leave the mouse pointer out, so the page draws one where the mouse is. */
function drawCursor() {
  const cursor = document.createElement("div");
  cursor.style.cssText =
    "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;translate:-99px 0";
  cursor.innerHTML = `<svg width="26" height="34" viewBox="0 0 26 34" style="display:block">
    <path d="M2 2v24l6-5.5 4 9.5 4.500-2-4-9H21z" fill="#1b1a18" stroke="#f6f3ec" stroke-width="2"/></svg>`;
  document.body.append(cursor);
  addEventListener(
    "mousemove",
    ({ clientX, clientY }) => {
      cursor.style.translate = `${clientX - 2}px ${clientY - 2}px`;
    },
    true,
  );
  for (const [type, scale] of [
    ["mousedown", "0.8"],
    ["mouseup", "1"],
  ]) {
    addEventListener(
      type,
      () => {
        cursor.style.scale = scale;
      },
      true,
    );
  }
}

/** Takes pictures as fast as the browser gives them and notes when each was taken. */
async function startCamera(page) {
  const session = await page.context().newCDPSession(page);
  const shots = [];
  let rolling = true;
  const loop = (async () => {
    while (rolling) {
      const at = performance.now();
      const { data } = await session.send("Page.captureScreenshot", {
        format: "png",
        optimizeForSpeed: true,
      });
      shots.push({ at, data });
    }
  })();
  return async () => {
    rolling = false;
    await loop;
    return shots;
  };
}

async function perform(page) {
  let at = { x: 620, y: 700 };
  const glide = async (to, ms) => {
    const from = at;
    const start = performance.now();
    for (let t = 0; t < 1; ) {
      t = Math.min(1, (performance.now() - start) / ms);
      const eased = t * t * (3 - 2 * t);
      at = { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
      await page.mouse.move(at.x, at.y);
      await sleep(12);
    }
  };
  const middle = async (locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error(`Not on the page: ${locator}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  };
  const click = async (locator, ms) => {
    await glide(await middle(locator), ms);
    await page.mouse.down();
    await sleep(70);
    await page.mouse.up();
  };

  // 1. Drag the time slider. The needle follows the hand, the server sends the verdict.
  const slider = page.getByRole("slider", { name: "Time", exact: true });
  const { box, y } = await middle(slider);
  const { value, min, max } = await slider.evaluate(({ value, min, max }) => ({
    value: Number(value),
    min: Number(min),
    max: Number(max),
  }));
  const xOf = (time) => box.x + 7 + ((time - min) / (max - min)) * (box.width - 14);
  await glide({ x: xOf(value), y }, 450);
  await page.mouse.down();
  await glide({ x: xOf(40), y }, 800);
  await sleep(150);
  await glide({ x: xOf(14), y }, 1000);
  await page.mouse.up();
  await sleep(750);

  // 2. Open the panel.
  await click(page.getByRole("button", { name: "[ X-RAY ]" }), 600);
  await sleep(900);

  // 3. Ask the canary engine about the same shot.
  await click(page.getByText("CANARY v2"), 450);
  await sleep(1300);

  // 4. Log the shot: the write purges the cached list, a read misses, the next one hits.
  await glide({ x: 420, y: 600 }, 350);
  const logButton = page.getByRole("button", { name: "Log this shot" });
  await logButton.evaluate((element) =>
    element.closest("section").scrollIntoView({ block: "end", behavior: "smooth" }),
  );
  await sleep(550);
  await click(page.getByRole("button", { name: "Sour", exact: true }), 350);
  await sleep(150);
  await click(logButton, 400);
  await glide({ x: 760, y: 330 }, 450);
  await sleep(2300);
}

function assemble(shots) {
  const list = shots.map(({ at, data }, i) => {
    const file = `${FRAMES}/${String(i).padStart(4, "0")}.png`;
    writeFileSync(file, Buffer.from(data, "base64"));
    const seconds = ((shots[i + 1]?.at ?? at + 70) - at) / 1000;
    return `file '${file}'\nduration ${seconds.toFixed(4)}`;
  });
  writeFileSync(`${FRAMES}/list.txt`, `${list.join("\n")}\n`);
  // No dithering: it would speckle the flat paper and blur the type.
  const filter =
    `fps=${FPS},split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];` +
    "[b][p]paletteuse=dither=none:diff_mode=rectangle";
  const input = ["-f", "concat", "-safe", "0", "-i", `${FRAMES}/list.txt`];
  execFileSync("ffmpeg", [
    "-y",
    "-v",
    "error",
    ...input,
    "-vf",
    filter,
    "-loop",
    "0",
    OUTPUT,
  ]);
}

const server = await startWorker();
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
try {
  const page = await browser.newPage({ viewport: VIEWPORT });
  const answers = [];
  page.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (!pathname.startsWith("/api/")) return;
    const cache = response.headers()["x-dialin-cache"];
    answers.push(
      `${response.request().method()} ${pathname} ${response.status()} ${cache}`,
    );
  });
  await page.goto(URL_ROOT);
  await page.locator("#ledger li").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(drawCursor);
  await page.mouse.move(620, 700);
  await sleep(500);

  const stop = await startCamera(page);
  await sleep(350);
  await perform(page);
  const shots = await stop();

  // The recording is only kept if it shows what the README says it shows.
  const seen = answers.filter((a) => a.includes("/api/shots")).slice(-3);
  const wanted = [
    "POST /api/shots 201 PURGED",
    "GET /api/shots 200 MISS",
    "GET /api/shots 200 HIT",
  ];
  if (seen.join() !== wanted.join())
    throw new Error(`Recorded the wrong story: ${seen.join(", ")}`);

  assemble(shots);
  const seconds = (shots.at(-1).at - shots[0].at) / 1000;
  const megabytes = statSync(OUTPUT).size / 1e6;
  console.log(answers.join("\n"));
  console.log(
    `${OUTPUT}: ${seconds.toFixed(1)} s, ${shots.length} pictures, ${megabytes.toFixed(2)} MB`,
  );
} finally {
  await browser.close();
  process.kill(-server.pid);
}
