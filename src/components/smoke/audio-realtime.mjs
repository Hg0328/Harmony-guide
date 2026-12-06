// Real-time audio smoke test (manual, not part of the CI gate). Usage, after `npm run build`:
//   node src/components/smoke/audio-realtime.mjs
// Plays Twinkle (3 singers) on a *real-time* AudioContext in headless Chromium for every sound mode, with the
// default count-in on and with accompaniment on, and taps the master output (the last node before the
// destination) with an AnalyserNode. A mode passes if the output RMS exceeds -60 dBFS within 2 s after the
// count-in ends. Count-in clicks go straight to the destination and are not on the tapped path, so they cannot
// mask silence. The offline-render checks cannot catch scheduling or real-time clock bugs; this one can.
//   SMOKE_URL=http://localhost:3103/ reuses a running server instead of starting one.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire("/opt/node-tools/node_modules/");
const { chromium } = require("playwright");

const PORT = process.env.SMOKE_PORT ?? "3124";
const URL = process.env.SMOKE_URL ?? `http://localhost:${PORT}/`;
const server = process.env.SMOKE_URL ? null : spawn("npx", ["next", "start", "-p", PORT], { stdio: "ignore" });
process.on("exit", () => server?.kill());

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(URL)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}

// [label, sound select value, instrument select value]
const MODES = [
  ["choir (아~)", "choir", null],
  ["solfege (계이름)", "solfege", null],
  ["piano", "instrument", "piano"],
  ["guitar", "instrument", "guitar"],
  ["voice", "instrument", "voice"],
  ["tone", "instrument", "tone"],
  ["mixed", "instrument", "mixed"],
];

/** Tap every WaveShaper -> destination connection (the master chain's last hop) with an analyser. */
function installTap() {
  window.__tap = { analysers: [], samples: [] };
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = origConnect.call(this, dest, ...rest);
    if (this instanceof WaveShaperNode && dest instanceof AudioDestinationNode) {
      const an = this.context.createAnalyser();
      an.fftSize = 2048;
      origConnect.call(this, an);
      window.__tap.analysers.push(an);
    }
    return r;
  };
  const buf = new Float32Array(2048);
  setInterval(() => {
    const an = window.__tap.analysers[window.__tap.analysers.length - 1];
    if (!an) return;
    an.getFloatTimeDomainData(buf);
    let sq = 0;
    for (let i = 0; i < buf.length; i++) sq += buf[i] * buf[i];
    const rms = Math.sqrt(sq / buf.length);
    window.__tap.samples.push({ t: performance.now(), db: rms > 0 ? 20 * Math.log10(rms) : -Infinity });
  }, 50);
}

async function runMode(browser, [label, sound, inst], { accompaniment, countIn }) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(installTap);
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.click('label:has-text("Twinkle")');
  await page.click('[data-testid="next"]');
  await page.click('label:has-text("3명")');
  for (let i = 0; i < 3; i++) await page.click('[data-testid="next"]');
  await page.waitForSelector('[data-testid="timbre"]');
  await page.selectOption('[data-testid="timbre"]', sound);
  if (inst) await page.selectOption('[data-testid="instrument"]', inst);
  const box = page.locator('[data-testid="count-in"]');
  if ((await box.isChecked()) !== countIn) await (countIn ? box.check() : box.uncheck());
  if (accompaniment) await page.check('[data-testid="acc-on"]');
  const t0 = await page.evaluate(() => performance.now());
  await page.click('[data-testid="play"]');
  await page.waitForTimeout(9000);
  const samples = await page.evaluate(() => window.__tap.samples);
  await ctx.close();
  const first = samples.find((s) => s.t >= t0 && s.db > -60);
  const peak = samples.reduce((m, s) => Math.max(m, s.db), -Infinity);
  return { label, firstSoundSec: first ? +((first.t - t0) / 1000).toFixed(2) : null, peakRmsDb: +peak.toFixed(1) };
}

await waitForServer();
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
let failed = 0;
for (const countIn of [true, false]) {
  for (const accompaniment of [false, true]) {
    for (const mode of MODES) {
      const r = await runMode(browser, mode, { accompaniment, countIn });
      // Count-in is 4 beats at the song tempo (about 2.4 s for Twinkle); sound must follow within 2 s of it.
      const limit = (countIn ? 2.6 : 0) + 2;
      const ok = r.firstSoundSec !== null && r.firstSoundSec <= limit;
      if (!ok) failed++;
      console.log(`${ok ? "ok  " : "FAIL"} countIn=${countIn} acc=${accompaniment} ${r.label}: first sound ${r.firstSoundSec ?? "never"} s, peak RMS ${r.peakRmsDb} dBFS`);
    }
  }
}
await browser.close();
if (failed) {
  console.error(`${failed} case(s) silent or late`);
  process.exit(1);
}
console.log("all cases audible");
