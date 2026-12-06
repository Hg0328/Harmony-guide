/**
 * "아~" choir voice: sawtooth source -> parallel band-pass formant filters for the vowel /a/ -> soft envelope,
 * with a slow-onset vibrato. Notes that belong to the same syllable are joined into one legato chain.
 */

export const CHOIR = {
  /** Vowel /a/ formants (Hz): F1, F2, F3. */
  formants: [700, 1200, 2600] as const,
  bandwidth: [80, 100, 120] as const,
  gains: [1, 0.5, 0.25] as const,
  /** Formant scale for parts in a male range. */
  maleFormantScale: 0.88,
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

export interface ChoirItem {
  midi: number;
  /** Audio-context start/end times. */
  on: number;
  off: number;
  lyric?: string;
}

/** A lyric that continues the previous syllable (melisma): empty, "-" or "_". */
export function continuesSyllable(lyric: string | undefined): boolean {
  return lyric === undefined || lyric.trim() === "" || lyric.trim() === "-" || lyric.trim() === "_";
}

/** Group time-ordered items into legato chains: touching notes of one syllable at different pitches. */
export function planChains(items: readonly ChoirItem[]): ChoirItem[][] {
  const chains: ChoirItem[][] = [];
  for (const it of items) {
    const chain = chains[chains.length - 1];
    const prev = chain?.[chain.length - 1];
    if (prev && Math.abs(it.on - prev.off) <= CHOIR.joinGapSec && it.midi !== prev.midi && continuesSyllable(it.lyric)) chain.push(it);
    else chains.push([it]);
  }
  return chains;
}

export function isMalePart(midis: readonly number[]): boolean {
  if (!midis.length) return false;
  const s = [...midis].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] < CHOIR.maleBelowMidi;
}

export function formantsFor(male: boolean): number[] {
  return CHOIR.formants.map((f) => (male ? f * CHOIR.maleFormantScale : f));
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
  env.gain.setValueAtTime(pts[0][1], pts[0][0]);
  env.gain.linearRampToValueAtTime(pts[1][1], pts[1][0]);
  env.gain.setValueAtTime(pts[2][1], pts[2][0]);
  env.gain.linearRampToValueAtTime(pts[3][1], pts[3][0]);
  env.connect(dest);

  const all: AudioNode[] = [env];
  const src = ctx.createGain();
  all.push(src);
  const formants = formantsFor(male);
  formants.forEach((f, k) => {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = f / CHOIR.bandwidth[k];
    const g = ctx.createGain();
    g.gain.value = CHOIR.gains[k];
    src.connect(bp).connect(g).connect(env);
    all.push(bp, g);
  });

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
