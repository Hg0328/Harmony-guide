import type { Note } from "@/lib/types";
import { firstActiveIndex, midiToFreq, totalDuration } from "./mix";

const LOOKAHEAD_SEC = 0.15;
const TICK_MS = 25;
const WAVEFORMS: OscillatorType[] = ["triangle", "sine", "square", "sawtooth"];

interface Voice {
  osc: OscillatorNode;
  env: GainNode;
}

/**
 * Web Audio guide-tone player. One gain bus per part so mute/solo/practice
 * changes apply instantly; notes are scheduled ahead with a short lookahead
 * timer (the standard "two clocks" pattern), so tempo changes and seeks
 * only need to reset the scheduler.
 */
export class GuidePlayer {
  private ctx: AudioContext | null = null;
  private buses: GainNode[] = [];
  private voices = new Set<Voice>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private next: number[] = [];

  private rate = 1;
  private anchorSong = 0;
  private anchorCtx = 0;
  private playing = false;
  private gains: number[];
  readonly duration: number;

  onEnded: (() => void) | null = null;

  constructor(private readonly parts: readonly (readonly Note[])[]) {
    this.duration = totalDuration(parts);
    this.gains = parts.map(() => 1);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Current song position in seconds (song time, independent of tempo). */
  position(): number {
    if (!this.playing || !this.ctx) return this.anchorSong;
    const t = this.anchorSong + (this.ctx.currentTime - this.anchorCtx) * this.rate;
    return Math.max(0, Math.min(this.duration, t));
  }

  async play(): Promise<void> {
    if (this.playing || this.parts.length === 0) return;
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") await ctx.resume();
    if (this.anchorSong >= this.duration) this.anchorSong = 0;
    this.anchorCtx = ctx.currentTime + 0.05;
    this.resetIndices(this.anchorSong);
    this.playing = true;
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  pause(): void {
    if (!this.playing) return;
    this.anchorSong = this.position();
    this.playing = false;
    this.stopScheduler();
  }

  seek(songSec: number): void {
    const t = Math.max(0, Math.min(this.duration, songSec));
    const wasPlaying = this.playing;
    if (wasPlaying) this.stopScheduler();
    this.anchorSong = t;
    if (wasPlaying && this.ctx) {
      this.anchorCtx = this.ctx.currentTime + 0.02;
      this.resetIndices(t);
      this.timer = setInterval(() => this.tick(), TICK_MS);
      this.tick();
    }
  }

  /** Playback rate relative to the song's own tempo (1 = original). */
  setRate(rate: number): void {
    if (!(rate > 0) || rate === this.rate) return;
    const pos = this.position();
    this.rate = rate;
    this.seek(pos);
  }

  setGains(gains: readonly number[]): void {
    this.gains = this.parts.map((_, i) => gains[i] ?? 1);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.buses.forEach((bus, i) => bus.gain.setTargetAtTime(this.gains[i], now, 0.015));
  }

  dispose(): void {
    this.playing = false;
    this.stopScheduler();
    this.onEnded = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    const master = ctx.createGain();
    // Headroom so up to four simultaneous parts do not clip.
    master.gain.value = 0.6 / Math.max(1, this.parts.length);
    master.connect(ctx.destination);
    this.buses = this.parts.map((_, i) => {
      const bus = ctx.createGain();
      bus.gain.value = this.gains[i];
      bus.connect(master);
      return bus;
    });
    this.ctx = ctx;
    return ctx;
  }

  private resetIndices(t: number): void {
    this.next = this.parts.map((notes) => firstActiveIndex(notes, t));
  }

  private stopScheduler(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx?.currentTime ?? 0;
    for (const v of this.voices) {
      v.env.gain.cancelScheduledValues(now);
      v.env.gain.setTargetAtTime(0, now, 0.01);
      try {
        v.osc.stop(now + 0.05);
      } catch {
        // already stopped
      }
    }
    this.voices.clear();
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const pos = this.position();
    if (pos >= this.duration) {
      this.playing = false;
      this.stopScheduler();
      this.anchorSong = 0;
      this.onEnded?.();
      return;
    }
    const horizon = pos + LOOKAHEAD_SEC * this.rate;
    this.parts.forEach((notes, p) => {
      let i = this.next[p];
      while (i < notes.length && notes[i].startSec < horizon) {
        this.scheduleNote(ctx, p, notes[i]);
        i++;
      }
      this.next[p] = i;
    });
  }

  private scheduleNote(ctx: AudioContext, part: number, note: Note): void {
    const songStart = Math.max(note.startSec, this.anchorSong);
    const songEnd = note.startSec + note.durationSec;
    if (songEnd <= songStart) return;
    const start = Math.max(ctx.currentTime, this.anchorCtx + (songStart - this.anchorSong) / this.rate);
    const end = this.anchorCtx + (songEnd - this.anchorSong) / this.rate;
    const len = end - start;
    if (len <= 0) return;
    const attack = Math.min(0.015, len / 3);
    const release = Math.min(0.06, len / 3);

    const osc = ctx.createOscillator();
    osc.type = WAVEFORMS[part % WAVEFORMS.length];
    osc.frequency.value = midiToFreq(note.midi);
    const env = ctx.createGain();
    const peak = osc.type === "square" || osc.type === "sawtooth" ? 0.35 : 1;
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(peak, start + attack);
    env.gain.setValueAtTime(peak, end - release);
    env.gain.linearRampToValueAtTime(0, end);
    osc.connect(env).connect(this.buses[part]);
    osc.start(start);
    osc.stop(end + 0.02);

    const voice: Voice = { osc, env };
    this.voices.add(voice);
    osc.onended = () => {
      this.voices.delete(voice);
      env.disconnect();
    };
  }
}
