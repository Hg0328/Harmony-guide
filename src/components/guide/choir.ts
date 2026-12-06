/**
 * "아~" choir voice: sawtooth source -> parallel band-pass formant filters for the vowel /a/ -> soft envelope,
 * with a slow-onset vibrato. Notes that belong to the same syllable are joined into one legato chain.
 */

export const CHOIR = {
  bandwidth: [80, 100, 120] as const,
  gains: [1, 0.5, 0.25] as const,
  /** Parts whose median pitch is below this MIDI note are treated as male-range. */
  maleBelowMidi: 58,
  attackSec: 0.06,
  releaseSec: 0.12,
  vibratoHz: 5,
  /** Vibrato starts this long after a chain begins, then grows over `vibratoRampSec`. */
  vibratoDelaySec: 0.3,
  vibratoRampSec: 0.5,
  vibratoCents: 14,
  /** Portamento between legato notes. */
  glideSec: 0.04,
  /** Gap between two notes (real seconds) that still counts as connected. */
  joinGapSec: 0.03,
  /** Detune (cents) of the two ensemble oscillators. */
  ensembleCents: 6,
  peak: 0.3,
  /** Harmony parts sit under the melody. */
  harmonyLevel: 0.8,
} as const;

export type Formants = readonly [number, number, number];

/**
 * Korean vowel formants (Hz, F1-F3) from Yang (1996), separately for male and female speakers. A part uses the male
 * or the female set according to its pitch range (see `isMalePart`). Used by both the "아~" choir (ㅏ) and the
 * solfege voice. X-SAMPA symbols in the source data: ㅏ=a, ㅔ=e, ㅗ=o, ㅣ=i.
 */
export const KOREAN_VOWELS = {
  male: {
    ㅏ: [738, 1372, 2573],
    ㅔ: [490, 1968, 2644],
    ㅗ: [448, 945, 2674],
    ㅣ: [341, 2219, 3047],
  },
  female: {
    ㅏ: [986, 1794, 2957],
    ㅔ: [650, 2377, 3068],
    ㅗ: [499, 1029, 3068],
    ㅣ: [344, 2814, 3471],
  },
} as const satisfies Record<"male" | "female", Record<string, Formants>>;
export type KoreanVowel = keyof (typeof KOREAN_VOWELS)["male"];
export const KOREAN_VOWELS_SOURCE =
  "R 패키지 phonTools 0.2-2.2 (CRAN, GitHub 미러 cran/phonTools) 데이터셋 y96 — Yang, B. (1996). A comparative study of American English and Korean vowels produced by male and female speakers. Journal of Phonetics, 24, 245-261. 한국어 화자 60명 평균(패키지 설명 기준), 남성·여성 따로.";

/** Movable-do syllable -> sung vowel (도·솔=ㅗ, 레=ㅔ, 미·시=ㅣ, 파·라=ㅏ). Sharps use the base syllable. */
export const SOLFEGE_VOWEL: Record<string, KoreanVowel> = { 도: "ㅗ", 레: "ㅔ", 미: "ㅣ", 파: "ㅏ", 솔: "ㅗ", 라: "ㅏ", 시: "ㅣ" };
const SOLFEGE_ONSET: Record<string, Consonant["kind"]> = { 도: "flap", 레: "flap", 미: "nasal", 파: "burst", 솔: "fricative", 라: "flap", 시: "fricative" };

export interface Consonant {
  /** flap = ㄷ·ㄹ short voiced tap, nasal = ㅁ hum, burst = ㅍ, fricative = ㅅ noise. */
  kind: "flap" | "nasal" | "burst" | "fricative";
  /** Seconds, at most 0.05. */
  dur: number;
  /** Relative level against the vowel peak. */
  level: number;
}

const CONSONANTS: Record<Consonant["kind"], Consonant> = {
  flap: { kind: "flap", dur: 0.025, level: 0.45 },
  nasal: { kind: "nasal", dur: 0.045, level: 0.7 },
  burst: { kind: "burst", dur: 0.02, level: 0.6 },
  fricative: { kind: "fricative", dur: 0.045, level: 0.35 },
};

export function baseSyllable(syl: string): string {
  return syl.replace("#", "");
}
export function vowelOfSyllable(syl: string): KoreanVowel {
  return SOLFEGE_VOWEL[baseSyllable(syl)] ?? "ㅏ";
}
export function consonantOfSyllable(syl: string): Consonant {
  return CONSONANTS[SOLFEGE_ONSET[baseSyllable(syl)] ?? "flap"];
}

export interface ChoirItem {
  midi: number;
  /** Audio-context start/end times. */
  on: number;
  off: number;
  lyric?: string;
  /** Vowel of this note (default ㅏ, the "아~" choir vowel). */
  vowel?: KoreanVowel;
  /** Solfege mode: a new syllable starts here (consonant + vowel change). */
  consonant?: Consonant;
}

/**
 * Solfege mode: which notes start a new syllable and what they are called. With lyrics, a new syllable begins at every
 * note that carries a lyric; without lyrics, whenever the solfege name changes. Notes inside a syllable keep its vowel.
 */
export function markSyllables(
  notes: ReadonlyArray<{ midi: number; lyric?: string }>,
  nameOf: (midi: number) => string,
): Array<{ syl: string; start: boolean }> {
  const hasLyrics = notes.some((n) => !continuesSyllable(n.lyric));
  const out: Array<{ syl: string; start: boolean }> = [];
  notes.forEach((n, i) => {
    const name = nameOf(n.midi);
    const start = i === 0 || (hasLyrics ? !continuesSyllable(n.lyric) : baseSyllable(name) !== baseSyllable(out[i - 1].syl));
    out.push({ syl: start ? name : out[i - 1].syl, start });
  });
  return out;
}

/** A lyric that continues the previous syllable (melisma): empty, "-" or "_". */
export function continuesSyllable(lyric: string | undefined): boolean {
  return lyric === undefined || lyric.trim() === "" || lyric.trim() === "-" || lyric.trim() === "_";
}

/**
 * Group time-ordered items into legato chains: touching notes at different pitches. By default only notes of one
 * syllable join; with `acrossSyllables` (solfege voice) a syllable change glides into the next vowel instead.
 */
export function planChains(items: readonly ChoirItem[], acrossSyllables = false): ChoirItem[][] {
  const chains: ChoirItem[][] = [];
  for (const it of items) {
    const chain = chains[chains.length - 1];
    const prev = chain?.[chain.length - 1];
    const joins = acrossSyllables ? true : continuesSyllable(it.lyric);
    if (prev && Math.abs(it.on - prev.off) <= CHOIR.joinGapSec && it.midi !== prev.midi && joins) chain.push(it);
    else chains.push([it]);
  }
  return chains;
}

export function isMalePart(midis: readonly number[]): boolean {
  if (!midis.length) return false;
  const s = [...midis].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] < CHOIR.maleBelowMidi;
}

export function formantsFor(vowel: KoreanVowel, male: boolean): Formants {
  return KOREAN_VOWELS[male ? "male" : "female"][vowel];
}

/** Vibrato depth (cents) `t` seconds after a chain starts: none for 0.3 s, then a gradual rise. */
export function vibratoDepthAt(t: number): number {
  if (t <= CHOIR.vibratoDelaySec) return 0;
  return CHOIR.vibratoCents * Math.min(1, (t - CHOIR.vibratoDelaySec) / CHOIR.vibratoRampSec);
}

/** Envelope breakpoints of one chain, for testing: [time, gain]. */
export function envelopePoints(chain: readonly ChoirItem[], peak: number): Array<[number, number]> {
  const start = chain[0].on;
  const end = chain[chain.length - 1].off;
  const attackEnd = Math.min(start + CHOIR.attackSec, (start + end) / 2);
  return [
    [start, 0],
    [attackEnd, peak],
    [Math.max(attackEnd, end), peak],
    [end + CHOIR.releaseSec, 0],
  ];
}

/** Consonants are unfiltered noise/hum, so they sit well below the vowel's nominal peak to match its real output level. */
const CONSONANT_GAIN = 0.25;

/** Formant move between two syllables (seconds). */
export const FORMANT_GLIDE_SEC = 0.04;

let noiseCache: WeakMap<BaseAudioContext, AudioBuffer> | null = null;
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  noiseCache ??= new WeakMap();
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.1), ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 12345; // deterministic noise
    for (let i = 0; i < d.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      d[i] = (seed / 0xffffffff) * 2 - 1;
    }
    noiseCache.set(ctx, b);
  }
  return b;
}

/** Short consonant (<= 50 ms) laid over the start of a syllable. */
function buildConsonant(ctx: AudioContext, dest: AudioNode, it: ChoirItem, peak: number): AudioNode[] {
  const c = it.consonant as Consonant;
  const out = ctx.createGain();
  out.connect(dest);
  const t = it.on;
  const amp = peak * c.level * CONSONANT_GAIN;
  // Start silent: a source that begins exactly on a sample frame would otherwise pass one sample at the default gain 1.
  out.gain.value = 0;
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(amp, t + Math.min(0.006, c.dur / 3));
  out.gain.linearRampToValueAtTime(0, t + c.dur);
  const nodes: AudioNode[] = [out];
  if (c.kind === "nasal") {
    // ㅁ: a low hum at the note's pitch.
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 440 * Math.pow(2, (it.midi - 69) / 12);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 350;
    osc.connect(lp).connect(out);
    osc.start(t);
    osc.stop(t + c.dur + 0.01);
    nodes.push(osc, lp);
    return nodes;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  const filt = ctx.createBiquadFilter();
  if (c.kind === "fricative") {
    // ㅅ: high-frequency hiss.
    filt.type = "highpass";
    filt.frequency.value = 5000;
  } else {
    // ㄷ·ㄹ: a mid-high tap; ㅍ: a lower, softer pop.
    filt.type = "bandpass";
    filt.frequency.value = c.kind === "flap" ? 3000 : 1200;
    filt.Q.value = 0.8;
  }
  noise.connect(filt).connect(out);
  noise.start(t);
  noise.stop(t + c.dur + 0.01);
  nodes.push(noise, filt);
  if (c.kind === "flap") {
    // Voiced tap: a short pitched thump under the click.
    const osc = ctx.createOscillator();
    osc.frequency.value = 440 * Math.pow(2, (it.midi - 69) / 12);
    const g = ctx.createGain();
    g.gain.value = 0.5;
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + c.dur + 0.01);
    nodes.push(osc, g);
  }
  return nodes;
}

/** Smallest allowed gap (Hz) between F1 and F2 after F1 is raised. */
export const MIN_F1_F2_GAP = 300;
/** F1 is kept at least this far above the fundamental (singer's formant tuning). */
export const F1_OVER_F0 = 1.1;
/** Bandwidth growth ceiling when the fundamental is high. */
const MAX_BW_SCALE = 3;
const BW_REF_HZ = 300;

export const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export interface TunedFormants {
  f: [number, number, number];
  bw: [number, number, number];
}

/**
 * Formants for one note. Table values are speaking measurements; when F0 climbs past F1 there is no harmonic in the F1
 * band, so F1 follows F0 (F1 = max(table F1, 1.1 x F0)), F2 is pushed up to stay 300 Hz above F1 (and F3 above F2 if
 * that would collide), and the filter bandwidths widen with F0 so sparse harmonics still carry the vowel colour.
 */
export function tuneFormants(table: Formants, f0: number): TunedFormants {
  const f1 = Math.max(table[0], F1_OVER_F0 * f0);
  const f2 = Math.max(table[1], f1 + MIN_F1_F2_GAP);
  const f3 = Math.max(table[2], f2 + MIN_F1_F2_GAP);
  const widen = Math.min(MAX_BW_SCALE, Math.max(1, f0 / BW_REF_HZ));
  return { f: [f1, f2, f3], bw: [CHOIR.bandwidth[0] * widen, CHOIR.bandwidth[1] * widen, CHOIR.bandwidth[2] * widen] };
}

/** Estimated relative RMS of the sawtooth source through the formant bank (first 8 kHz of harmonics). */
export function estimatedLevel(t: TunedFormants, f0: number): number {
  let sum = 0;
  for (let h = 1; h * f0 <= 8000; h++) {
    const f = h * f0;
    let gain = 0;
    for (let k = 0; k < 3; k++) {
      const q = t.f[k] / t.bw[k];
      gain += CHOIR.gains[k] / Math.sqrt(1 + q * q * (f / t.f[k] - t.f[k] / f) ** 2);
    }
    sum += (gain / h) ** 2;
  }
  return Math.sqrt(sum / 2);
}

/** Reference level the estimate is normalised to (female ㅏ at C4, untuned). */
const REFERENCE_LEVEL = estimatedLevel(tuneFormants(KOREAN_VOWELS.female["ㅏ"], midiToHz(60)), midiToHz(60));
const COMP_MIN = 0.25;
const COMP_MAX = 4;

/** Gain that keeps overall loudness about the same for every pitch and vowel. */
export function loudnessComp(t: TunedFormants, f0: number): number {
  return Math.min(COMP_MAX, Math.max(COMP_MIN, REFERENCE_LEVEL / estimatedLevel(t, f0)));
}

export interface ChoirNodes {
  oscillators: OscillatorNode[];
  env: GainNode;
  all: AudioNode[];
  /** Audio time after which everything is silent. */
  until: number;
}

/** Builds and schedules one legato chain. `dest` is the part's gain node. */
export function buildChoirChain(ctx: AudioContext, dest: AudioNode, chain: readonly ChoirItem[], male: boolean, level: number): ChoirNodes {
  const start = chain[0].on;
  const end = chain[chain.length - 1].off;
  const stopAt = end + CHOIR.releaseSec + 0.03;
  const freq = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

  const env = ctx.createGain();
  const pts = envelopePoints(chain, CHOIR.peak * level);
  env.gain.value = 0; // silent until the attack (see buildConsonant)
  env.gain.setValueAtTime(pts[0][1], pts[0][0]);
  env.gain.linearRampToValueAtTime(pts[1][1], pts[1][0]);
  env.gain.setValueAtTime(pts[2][1], pts[2][0]);
  env.gain.linearRampToValueAtTime(pts[3][1], pts[3][0]);
  env.connect(dest);

  const all: AudioNode[] = [env];
  const src = ctx.createGain();
  all.push(src);
  const tuned = (it: ChoirItem): TunedFormants => tuneFormants(formantsFor(it.vowel ?? "ㅏ", male), midiToHz(it.midi));
  const lev = ctx.createGain();
  lev.connect(env);
  all.push(lev);
  const t0 = tuned(chain[0]);
  lev.gain.setValueAtTime(loudnessComp(t0, midiToHz(chain[0].midi)), start);
  for (let k = 0; k < 3; k++) {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(t0.f[k], start);
    bp.Q.setValueAtTime(t0.f[k] / t0.bw[k], start);
    // Moving to another note or syllable shifts the formants smoothly over FORMANT_GLIDE_SEC.
    for (let i = 1; i < chain.length; i++) {
      const a0 = tuned(chain[i - 1]);
      const a1 = tuned(chain[i]);
      const at = chain[i].on;
      const dur = Math.min(FORMANT_GLIDE_SEC, chain[i].off - chain[i].on);
      bp.frequency.setValueAtTime(a0.f[k], at);
      bp.frequency.linearRampToValueAtTime(a1.f[k], at + dur);
      bp.Q.setValueAtTime(a0.f[k] / a0.bw[k], at);
      bp.Q.linearRampToValueAtTime(a1.f[k] / a1.bw[k], at + dur);
    }
    const g = ctx.createGain();
    g.gain.value = CHOIR.gains[k];
    src.connect(bp).connect(g).connect(lev);
    all.push(bp, g);
  }
  for (let i = 1; i < chain.length; i++) {
    const at = chain[i].on;
    const dur = Math.min(FORMANT_GLIDE_SEC, chain[i].off - chain[i].on);
    lev.gain.setValueAtTime(loudnessComp(tuned(chain[i - 1]), midiToHz(chain[i - 1].midi)), at);
    lev.gain.linearRampToValueAtTime(loudnessComp(tuned(chain[i]), midiToHz(chain[i].midi)), at + dur);
  }
  const peak = CHOIR.peak * level;
  for (const it of chain) if (it.consonant) all.push(...buildConsonant(ctx, dest, it, peak));

  // Vibrato (cents) shared by the ensemble oscillators; it starts late and grows slowly.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = CHOIR.vibratoHz;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, start);
  depth.gain.setValueAtTime(0, start + CHOIR.vibratoDelaySec);
  depth.gain.linearRampToValueAtTime(CHOIR.vibratoCents, start + CHOIR.vibratoDelaySec + CHOIR.vibratoRampSec);
  lfo.connect(depth);
  lfo.start(start);
  lfo.stop(stopAt);
  all.push(lfo, depth);

  const oscillators: OscillatorNode[] = [lfo];
  for (const cents of [-CHOIR.ensembleCents, CHOIR.ensembleCents]) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.detune.value = cents;
    depth.connect(osc.detune);
    osc.frequency.setValueAtTime(freq(chain[0].midi), start);
    for (let i = 1; i < chain.length; i++) {
      const at = chain[i].on;
      const glide = Math.min(CHOIR.glideSec, (chain[i].off - chain[i].on) / 2, (chain[i - 1].off - chain[i - 1].on) / 2);
      osc.frequency.setValueAtTime(freq(chain[i - 1].midi), at - glide);
      osc.frequency.linearRampToValueAtTime(freq(chain[i].midi), at + glide);
    }
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    osc.connect(mix).connect(src);
    osc.start(start);
    osc.stop(stopAt);
    oscillators.push(osc);
    all.push(osc, mix);
  }
  return { oscillators, env, all, until: stopAt };
}
