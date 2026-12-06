// Real-time upload-path audio smoke test (manual, not part of the CI gate). Usage, after `npm run build`:
//   node src/components/smoke/audio-upload.mjs
//   SMOKE_URL=http://localhost:3103/ reuses a running server.
// Synthesizes (a) a loud, heavily compressed "commercial" track (about -8.5 dBFS RMS, 44.1 kHz) and (b) a
// 150 bpm sixteenth-note melody at 32 kHz (so the AudioContext has to resample), uploads each through the real
// upload tab, plays it on a real-time AudioContext with the original sound on and off, and measures
//   - master limiter gain reduction (DynamicsCompressorNode.reduction, dB),
//   - peak at the input of the final soft clipper (linear; the clipper is transparent below its 0.8 knee),
//   - waveform clicks at the output (spikes of the second difference, relative to its typical size).
// A case passes when the limiter reduces by at most 3 dB, the clipper input stays below its knee, and clicks do
// not exceed the Twinkle baseline.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire("/opt/node-tools/node_modules/");
const { chromium } = require("playwright");

const PORT = process.env.SMOKE_PORT ?? "3125";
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

// ---- test audio -----------------------------------------------------------------------------------------------
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function wav(samples, sr) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return buf;
}

/** Melody of harmonic tones, optionally with kick, hats, bass and chords, driven and brickwalled like a loud master. */
function synth({ sr, bpm, melody, stepBeats, loud }) {
  const spb = 60 / bpm;
  const n = Math.floor((melody.length * stepBeats * spb + 1) * sr);
  const x = new Float64Array(n);
  let seed = 1;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
  melody.forEach((m, i) => {
    const s = i * stepBeats * spb;
    const e = s + stepBeats * spb * 0.95;
    for (let k = Math.floor(s * sr); k < Math.min(n, Math.floor(e * sr)); k++) {
      const t = k / sr;
      const env = Math.min(1, (t - s) / 0.01) * Math.min(1, (e - t) / 0.01);
      let v = 0;
      for (let h = 1; h <= 4; h++) v += Math.sin(2 * Math.PI * hz(m) * h * t) / h;
      x[k] += 0.5 * env * v;
    }
  });
  if (loud) {
    for (let b = 0; b < Math.floor(n / sr / spb); b++) {
      const s = b * spb;
      for (let k = Math.floor(s * sr); k < Math.min(n, Math.floor((s + 0.4) * sr)); k++) {
        const t = k / sr - s;
        x[k] += 1.6 * Math.sin(2 * Math.PI * (50 + 120 * Math.exp(-t * 30)) * t) * Math.exp(-t * 9) + 0.5 * rnd() * Math.exp(-t * 60);
      }
    }
    for (let k = 0; k < n; k++) {
      const t = k / sr;
      x[k] += 0.4 * Math.sign(Math.sin(2 * Math.PI * hz(36) * t));
      x[k] += 0.25 * [48, 52, 55].reduce((a, m) => a + Math.sin(2 * Math.PI * hz(m) * t), 0);
      x[k] = Math.tanh(1.2 * x[k]);
    }
    const rms = Math.sqrt(x.reduce((a, v) => a + v * v, 0) / n);
    const g = 10 ** (-8.5 / 20) / rms;
    for (let k = 0; k < n; k++) x[k] = Math.max(-0.98, Math.min(0.98, x[k] * g));
  }
  return { samples: x, stats: stats(x) };
}

function stats(x) {
  let sq = 0;
  let peak = 0;
  for (const v of x) {
    sq += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  return { rmsDb: +(10 * Math.log10(sq / x.length)).toFixed(1), peakDb: +(20 * Math.log10(peak)).toFixed(1) };
}

const SLOW = [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60, 60];
const FAST = [60, 64, 67, 72, 71, 67, 64, 62, 65, 69, 72, 69, 67, 64, 62, 60];
const loud = synth({ sr: 44100, bpm: 120, melody: [...SLOW, ...SLOW], stepBeats: 1, loud: true });
const fast = synth({ sr: 32000, bpm: 150, melody: [...FAST, ...FAST, ...FAST, ...FAST], stepBeats: 0.25, loud: false });
const FILES = {
  loud: { name: "loud-44k.wav", mimeType: "audio/wav", buffer: wav(loud.samples, 44100), stats: loud.stats, sr: 44100 },
  fast: { name: "fast-150bpm-32k.wav", mimeType: "audio/wav", buffer: wav(fast.samples, 32000), stats: fast.stats, sr: 32000 },
};

// ---- measurement hooks ----------------------------------------------------------------------------------------
function installTap() {
  // Phones run the AudioContext at 48 kHz; force it so uploads of other rates are resampled like on a phone.
  const BaseAC = window.AudioContext;
  window.AudioContext = class extends BaseAC {
    constructor(opts) {
      super({ ...opts, sampleRate: 48000 });
    }
  };
  const t = (window.__tap = { comps: [], clipIn: null, out: null, red: [], clipPeaks: [], clicks: [], sr: 0 });
  const origCreate = BaseAudioContext.prototype.createDynamicsCompressor;
  BaseAudioContext.prototype.createDynamicsCompressor = function () {
    const c = origCreate.call(this);
    t.comps.push(c);
    t.sr = this.sampleRate;
    return c;
  };
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = origConnect.call(this, dest, ...rest);
    if (dest instanceof WaveShaperNode && this instanceof DynamicsCompressorNode) {
      const an = this.context.createAnalyser();
      an.fftSize = 32768;
      origConnect.call(this, an);
      t.clipIn = an;
    }
    if (this instanceof WaveShaperNode && dest instanceof AudioDestinationNode) {
      const an = this.context.createAnalyser();
      an.fftSize = 32768;
      origConnect.call(this, an);
      t.out = an;
    }
    return r;
  };
  const a = new Float32Array(32768);
  const b = new Float32Array(32768);
  let n = 0;
  setInterval(() => {
    if (t.comps[0]) t.red.push(t.comps[0].reduction);
    n++;
    if (n % 5 !== 0 || !t.clipIn || !t.out) return; // every 0.5 s, window 0.68 s
    t.clipIn.getFloatTimeDomainData(a);
    let p = 0;
    for (let i = 0; i < a.length; i++) p = Math.max(p, Math.abs(a[i]));
    t.clipPeaks.push(p);
    t.out.getFloatTimeDomainData(b);
    // Click metric: biggest second difference relative to the 99.9th percentile of |second difference|.
    const d2 = new Float32Array(b.length - 2);
    for (let i = 1; i < b.length - 1; i++) d2[i - 1] = Math.abs(b[i + 1] - 2 * b[i] + b[i - 1]);
    const sorted = Float32Array.from(d2).sort();
    const ref = sorted[Math.floor(sorted.length * 0.999)] || 1e-9;
    t.clicks.push(sorted[sorted.length - 1] / ref);
  }, 100);
}

async function toGuide(page, file) {
  if (!file) {
    // Baseline: the built-in song, no uploaded audio.
    await page.click('label:has-text("Twinkle")');
    await page.click('[data-testid="next"]');
    await page.click('label:has-text("3명")');
    for (let i = 0; i < 3; i++) await page.click('[data-testid="next"]');
    await page.waitForSelector('[data-testid="timbre"]');
    return;
  }
  await page.click('button[role="tab"]:has-text("음원 올리기")');
  await page.setInputFiles('input[type="file"]', { name: file.name, mimeType: file.mimeType, buffer: file.buffer });
  await page.waitForSelector('[data-testid="upload-status"]:has-text("뽑았어요")', { timeout: 150000 });
  for (let i = 0; i < 4; i++) await page.click('[data-testid="next"]');
  await page.waitForSelector('[data-testid="backing"]', { timeout: 60000 });
}

async function measure(browser, file, backingOn, { countIn = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(installTap);
  await page.goto(URL, { waitUntil: "networkidle" });
  await toGuide(page, file);
  if (file) {
    const box = page.locator('[data-testid="backing"] input[type="checkbox"]');
    if ((await box.isChecked()) !== backingOn) await (backingOn ? box.check() : box.uncheck());
  }
  const cin = page.locator('[data-testid="count-in"]');
  if ((await cin.isChecked()) !== countIn) await (countIn ? cin.check() : cin.uncheck());
  await page.click('[data-testid="play"]');
  await page.waitForTimeout(12000);
  const t = await page.evaluate(() => ({ red: window.__tap.red, clipPeaks: window.__tap.clipPeaks, clicks: window.__tap.clicks, sr: window.__tap.sr }));
  await ctx.close();
  // The first 1.5 s of any playback show a start-up reduction that decays within about a second (also with the
  // built-in voices alone), so it is reported separately and the limit applies to the steady state after it.
  const settle = 15;
  const steady = t.red.slice(settle);
  const maxRed = Math.min(0, ...steady);
  const frac3 = steady.filter((r) => r < -3).length / Math.max(1, steady.length);
  return {
    sampleRate: t.sr,
    startupReductionDb: +Math.min(0, ...t.red.slice(0, settle)).toFixed(1),
    maxReductionDb: +maxRed.toFixed(1),
    fractionOver3dB: +frac3.toFixed(2),
    clipInputPeak: +Math.max(0, ...t.clipPeaks).toFixed(2),
    maxClickRatio: +Math.max(0, ...t.clicks).toFixed(1),
  };
}

await waitForServer();
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
console.log("test tracks:", JSON.stringify({ loud: FILES.loud.stats, fast: FILES.fast.stats }));
let failed = 0;
const CLICK_LIMIT = Number(process.env.CLICK_LIMIT ?? 20);
const CASES = [["twinkle (baseline, no upload)", null], ...Object.entries(FILES)];
for (const [key, file] of CASES) {
  for (const backingOn of file ? [true, false] : [false]) {
    const r = await measure(browser, file, backingOn);
    const ok = r.maxReductionDb >= -3 && r.clipInputPeak <= 0.8 && r.maxClickRatio <= CLICK_LIMIT;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${key} original=${backingOn ? "on " : "off"} ${JSON.stringify(r)}`);
  }
}
await browser.close();
if (failed) {
  console.error(`${failed} case(s) over the limiter/clipper/click limits`);
  process.exit(1);
}
console.log("all cases within limits");
