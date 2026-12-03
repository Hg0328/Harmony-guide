"use client";

import type { ThreeVoicePreset } from "@/lib/types";
import { midiToName } from "./guide/playerMath";

const radioLabel =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-zinc-400 px-4 py-2 text-sm has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 dark:border-zinc-600 dark:has-[:checked]:bg-blue-950";

export function SingerCountStep({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-semibold">How many people are singing?</legend>
      <div className="flex flex-wrap gap-2">
        {[2, 3, 4].map((n) => (
          <label key={n} className={radioLabel}>
            <input type="radio" name="singers" value={n} checked={value === n} onChange={() => onChange(n)} />
            {n} singers
          </label>
        ))}
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Singer 1 always takes the melody.</p>
    </fieldset>
  );
}

const PRESETS: Array<{ id: ThreeVoicePreset; title: string; desc: string }> = [
  { id: "below", title: "Below (default)", desc: "Melody, 3rd below, 5th below." },
  { id: "around", title: "Around", desc: "Melody, 3rd above, 3rd below." },
];

export function PresetStep({ value, onChange }: { value: ThreeVoicePreset; onChange: (p: ThreeVoicePreset) => void }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-semibold">Harmony layout for three singers</legend>
      <div className="flex flex-col gap-2">
        {PRESETS.map((p) => (
          <label key={p.id} className={radioLabel}>
            <input type="radio" name="preset" value={p.id} checked={value === p.id} onChange={() => onChange(p.id)} />
            <span>
              {p.title}
              <span className="block font-normal text-zinc-600 dark:text-zinc-400">{p.desc}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Range input strings: "" means not set. */
export interface RangeInput {
  low: string;
  high: string;
}

const MIDI_CHOICES = Array.from({ length: 84 - 36 + 1 }, (_, i) => 36 + i);

/** Returns an error message for a half-set or inverted range, otherwise null. */
export function rangeError(r: RangeInput): string | null {
  if ((r.low === "") !== (r.high === "")) return "Set both the lowest and highest note, or leave both on Not set.";
  if (r.low !== "" && Number(r.low) >= Number(r.high)) return "The lowest note must be below the highest note.";
  return null;
}

export function toRange(r: RangeInput): [number, number] | null {
  return r.low === "" || r.high === "" ? null : [Number(r.low), Number(r.high)];
}

export function RangesStep({
  singers,
  value,
  onChange,
}: {
  singers: number;
  value: RangeInput[];
  onChange: (v: RangeInput[]) => void;
}) {
  const set = (i: number, patch: Partial<RangeInput>) =>
    onChange(value.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const select =
    "min-h-11 rounded-md border border-zinc-400 bg-transparent px-2 text-sm dark:border-zinc-600";
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-semibold">Comfortable range per singer (optional)</legend>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Leave on Not set to let the engine choose.</p>
      {Array.from({ length: singers }, (_, i) => {
        const r = value[i] ?? { low: "", high: "" };
        const err = rangeError(r);
        return (
          <div key={i} className="flex flex-wrap items-center gap-3">
            <span className="w-20 text-sm font-medium">Singer {i + 1}</span>
            <label className="flex items-center gap-2 text-sm">
              Lowest
              <select className={select} value={r.low} onChange={(e) => set(i, { low: e.target.value })}>
                <option value="" className="text-black">Not set</option>
                {MIDI_CHOICES.map((m) => (
                  <option key={m} value={m} className="text-black">{midiToName(m)}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              Highest
              <select className={select} value={r.high} onChange={(e) => set(i, { high: e.target.value })}>
                <option value="" className="text-black">Not set</option>
                {MIDI_CHOICES.map((m) => (
                  <option key={m} value={m} className="text-black">{midiToName(m)}</option>
                ))}
              </select>
            </label>
            {err && (
              <p role="alert" className="w-full text-sm text-red-800 dark:text-red-300">
                Singer {i + 1}: {err}
              </p>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
