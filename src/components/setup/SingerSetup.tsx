"use client";

import { useId } from "react";
import type { Melody } from "@/lib/types";
import { midiName } from "../noteName";
import { isValidRange, MAX_SINGERS, MIN_SINGERS, RANGE_CEIL, RANGE_FLOOR, type SingerRange } from "./ranges";

interface SingerSetupProps {
  melody: Melody;
  singers: number;
  ranges: readonly SingerRange[];
  onSingersChange: (n: number) => void;
  onRangesChange: (ranges: SingerRange[]) => void;
}

const PITCHES = Array.from({ length: RANGE_CEIL - RANGE_FLOOR + 1 }, (_, i) => RANGE_FLOOR + i);
const COUNTS = Array.from({ length: MAX_SINGERS - MIN_SINGERS + 1 }, (_, i) => MIN_SINGERS + i);

export function SingerSetup({ melody, singers, ranges, onSingersChange, onRangesChange }: SingerSetupProps) {
  const countName = useId();
  const midis = melody.notes.map((n) => n.midi);
  const melodySpan: [number, number] = midis.length
    ? [Math.min(...midis), Math.max(...midis)]
    : [60, 72];

  const setRange = (i: number, r: SingerRange) => {
    const next = Array.from({ length: MAX_SINGERS }, (_, j) => ranges[j] ?? null);
    next[i] = r;
    onRangesChange(next);
  };

  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 font-medium">How many people are singing?</legend>
        <div className="inline-flex rounded-full border border-border bg-surface p-1">
          {COUNTS.map((n) => (
            <label
              key={n}
              className={`relative flex h-10 min-w-12 cursor-pointer items-center justify-center rounded-full px-4 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                singers === n ? "bg-accent text-accent-contrast" : ""
              }`}
            >
              <input
                type="radio"
                name={countName}
                value={n}
                checked={singers === n}
                onChange={() => onSingersChange(n)}
                className="sr-only"
              />
              {n}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">Singer 1 takes the melody; everyone else gets a harmony line.</p>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-medium">
          Comfortable ranges <span className="font-normal text-muted">(optional)</span>
        </legend>
        <p className="text-sm text-muted">
          The melody spans {midiName(melodySpan[0])}–{midiName(melodySpan[1])}. Set a range for a singer to keep their
          part within it.
        </p>
        <ul className="flex flex-col gap-2">
          {Array.from({ length: singers }, (_, i) => (
            <RangeRow
              key={i}
              index={i}
              range={ranges[i] ?? null}
              defaultRange={melodySpan}
              onChange={(r) => setRange(i, r)}
            />
          ))}
        </ul>
      </fieldset>
    </div>
  );
}

function RangeRow({
  index,
  range,
  defaultRange,
  onChange,
}: {
  index: number;
  range: SingerRange;
  defaultRange: [number, number];
  onChange: (r: SingerRange) => void;
}) {
  const id = useId();
  const label = `Singer ${index + 1}${index === 0 ? " (melody)" : ""}`;
  const invalid = !isValidRange(range);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-surface px-3 py-2">
      <label className="flex min-w-40 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={range !== null}
          onChange={(e) => onChange(e.target.checked ? defaultRange : null)}
        />
        {label}
      </label>
      {range && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`${id}-lo`} className="sr-only">
            {label} lowest note
          </label>
          <PitchSelect id={`${id}-lo`} value={range[0]} onChange={(v) => onChange([v, range[1]])} invalid={invalid} errId={`${id}-err`} />
          <span aria-hidden="true">to</span>
          <label htmlFor={`${id}-hi`} className="sr-only">
            {label} highest note
          </label>
          <PitchSelect id={`${id}-hi`} value={range[1]} onChange={(v) => onChange([range[0], v])} invalid={invalid} errId={`${id}-err`} />
        </div>
      )}
      {invalid && (
        <p id={`${id}-err`} className="w-full text-sm text-danger">
          The lowest note must be below the highest note.
        </p>
      )}
    </li>
  );
}

function PitchSelect({
  id,
  value,
  onChange,
  invalid,
  errId,
}: {
  id: string;
  value: number;
  onChange: (v: number) => void;
  invalid: boolean;
  errId: string;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errId : undefined}
      className="h-9 rounded-md border border-border bg-background px-2 font-mono"
    >
      {PITCHES.map((m) => (
        <option key={m} value={m}>
          {midiName(m)}
        </option>
      ))}
    </select>
  );
}
