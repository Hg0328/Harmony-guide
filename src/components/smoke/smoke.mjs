// Headless smoke test (manual, not part of the CI gate). Usage, after `npm run build`:
//   node src/components/smoke/smoke.mjs [screenshotDir]
// Uses the preinstalled Playwright from /opt/node-tools; chromium.launch() runs without options.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire("/opt/node-tools/node_modules/");
const { chromium } = require("playwright");

const PORT = process.env.SMOKE_PORT ?? "3123";
const URL = `http://localhost:${PORT}/`;
const shotDir = process.argv[2];
if (shotDir) mkdirSync(shotDir, { recursive: true });

const server = spawn("npx", ["next", "start", "-p", PORT], { stdio: "ignore" });
const stop = () => server.kill();
process.on("exit", stop);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}

function check(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok   ${msg}`);
}

async function run(browser, name, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(URL);

  const noOverflow = async (label) =>
    check(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${name}: no horizontal overflow (${label})`,
    );

  check(await page.getByRole("heading", { name: "Harmony Guide" }).isVisible(), `${name}: heading visible`);
  check(await page.getByTestId("next").isDisabled(), `${name}: Next disabled until a song is chosen`);
  await noOverflow("source");

  // Upload tab: all four states appear in the step list; a non-audio file gives the error screen.
  await page.getByRole("tab", { name: "Upload" }).click();
  check((await page.getByTestId("upload-steps").locator("li").count()) === 4, `${name}: four upload states listed`);
  await page.locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await page.getByTestId("upload-error").waitFor();
  check(true, `${name}: non-audio file shows error screen`);
  await page.getByRole("button", { name: "Try another file" }).click();
  // Undecodable audio file -> extractMelody error screen.
  await page.locator('input[type="file"]').setInputFiles({ name: "a.wav", mimeType: "audio/wav", buffer: Buffer.from("RIFF") });
  await page.getByTestId("upload-error").waitFor();
  check((await page.getByTestId("upload-error").innerText()).length > 0, `${name}: extraction error surfaced`);
  await noOverflow("upload error");

  // Library flow with 3 singers.
  await page.getByRole("tab", { name: "Library" }).click();
  await page.getByLabel(/Twinkle/).check();
  await page.getByTestId("next").click();
  await page.getByLabel("3 singers").check();
  await page.getByTestId("next").click();
  await page.getByLabel(/Around/).check();
  await page.getByTestId("next").click();
  await noOverflow("ranges");
  await page.getByTestId("next").click();

  await page.getByTestId("piano-roll").waitFor();
  check((await page.getByTestId("harmony-unavailable").count()) === 0, `${name}: no stub notice`);
  check((await page.getByRole("button", { name: /^Mute / }).count()) === 3, `${name}: 3 singers -> 3 parts`);
  await noOverflow("guide");
  const x0 = await page.getByTestId("playhead").getAttribute("x1");
  await page.getByRole("button", { name: "Play" }).click();
  await page.getByRole("button", { name: "Stop" }).waitFor();
  await page.waitForTimeout(700);
  const x1 = await page.getByTestId("playhead").getAttribute("x1");
  check(Number(x1) > Number(x0), `${name}: playhead moves during playback (${x0} -> ${x1})`);
  await page.getByRole("button", { name: "Mute Singer 1 – melody" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "Play" }).waitFor();
  if (shotDir) await page.screenshot({ path: `${shotDir}/${name}.png`, fullPage: true });

  check(errors.length === 0, `${name}: no console/page errors${errors.length ? ` ${errors.join(" | ")}` : ""}`);
  await page.close();
}

async function runSingers(browser, n) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(URL);
  await page.getByLabel(/Twinkle/).check();
  await page.getByTestId("next").click();
  await page.getByLabel(`${n} singers`).check();
  await page.getByTestId("next").click();
  if (n === 3) await page.getByTestId("next").click(); // preset step (default)
  await page.getByTestId("next").click(); // ranges step (skipped)
  await page.getByTestId("piano-roll").waitFor();
  check((await page.getByRole("button", { name: /^Mute / }).count()) === n, `${n} singers -> ${n} parts rendered`);
  check(errors.length === 0, `${n} singers: no console/page errors ${errors.join(" | ")}`);
  await page.close();
}

try {
  await waitForServer();
  const browser = await chromium.launch();
  await run(browser, "desktop-1280", 1280, 800);
  await run(browser, "mobile-375", 375, 812);
  for (const n of [2, 3, 4]) await runSingers(browser, n);
  await browser.close();
  console.log("smoke passed");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  stop();
}
