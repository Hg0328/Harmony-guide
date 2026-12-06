"use client";

import type { VoiceType } from "@/lib/harmony";
import { VOICE_TYPE_RANGES } from "@/lib/harmony";
import type { ThreeVoicePreset } from "@/lib/types";
import { midiToName } from "./guide/playerMath";
import { partColor } from "./guide/labels";

const radioLabel =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-zinc-500 px-4 py-2 text-base has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:checked]:font-semibold has-[:checked]:text-blue-950 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 dark:has-[:checked]:bg-blue-950 dark:has-[:checked]:text-blue-100";
const select = "min-h-11 rounded-md border border-zinc-500 bg-transparent px-2 text-base";
const hint = "text-base text-zinc-700 dark:text-zinc-300";

export const VOICE_OPTIONS: Array<{ id: VoiceType | ""; label: string }> = [
  { id: "", label: "모름" },
  { id: "soprano", label: "소프라노" },
  { id: "alto", label: "알토" },
  { id: "tenor", label: "테너" },
  { id: "bass", label: "베이스" },
];

export function SingerCountStep({
  value,
  onChange,
  voiceTypes,
  onVoiceTypes,
}: {
  value: number;
  onChange: (n: number) => void;
  voiceTypes: Array<VoiceType | null>;
  onVoiceTypes: (v: Array<VoiceType | null>) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-lg font-semibold">몇 명이 부르나요?</legend>
        <div className="flex flex-wrap gap-2">
          {[2, 3, 4].map((n) => (
            <label key={n} className={radioLabel}>
              <input type="radio" name="singers" value={n} checked={value === n} onChange={() => onChange(n)} />
              {n}명
            </label>
          ))}
        </div>
        <p className={hint}>가수 1은 항상 멜로디를 불러요.</p>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-lg font-semibold">가수별 성부</legend>
        <p className={hint}>성부를 고르면 그 성부의 기본 음역으로 화음을 맞춰요. 모르면 “모름”으로 두세요.</p>
        {Array.from({ length: value }, (_, i) => (
          <label key={i} className="flex flex-wrap items-center gap-3 text-base">
            <span className="flex w-24 items-center gap-2 font-medium">
              <span aria-hidden="true" className="inline-block h-4 w-4 rounded-sm" style={{ background: partColor(i) }} />
              가수 {i + 1}
            </span>
            <select
              className={select}
              value={voiceTypes[i] ?? ""}
              onChange={(e) => onVoiceTypes(voiceTypes.map((v, k) => (k === i ? ((e.target.value || null) as VoiceType | null) : v)))}
              data-testid={`voice-type-${i}`}
            >
              {VOICE_OPTIONS.map((o) => (
                <option key={o.id} value={o.id} className="text-black">
                  {o.label}
                  {o.id ? ` (${midiToName(VOICE_TYPE_RANGES[o.id][0])}–${midiToName(VOICE_TYPE_RANGES[o.id][1])})` : ""}
                </option>
              ))}
            </select>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

function presetOptions(singers: number): Array<{ id: ThreeVoicePreset; title: string; desc: string }> {
  const bass = singers === 4 ? ", 마지막 가수는 베이스" : "";
  if (singers === 2) {
    return [
      { id: "below", title: "아래 (기본)", desc: "멜로디 + 3도 아래 화음." },
      { id: "around", title: "위", desc: "멜로디 + 3도 위 화음." },
    ];
  }
  return [
    { id: "below", title: "아래 (기본)", desc: `멜로디가 맨 위, 화음은 3도 아래와 5도 아래${bass}.` },
    { id: "around", title: "위·아래", desc: `3도 위와 3도 아래로 멜로디를 감싸요${bass}.` },
  ];
}

export function PresetStep({ singers, value, onChange }: { singers: number; value: ThreeVoicePreset; onChange: (p: ThreeVoicePreset) => void }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-semibold">화음을 어디에 둘까요?</legend>
      <div className="flex flex-col gap-2">
        {presetOptions(singers).map((p) => (
          <label key={p.id} className={radioLabel}>
            <input type="radio" name="preset" value={p.id} checked={value === p.id} onChange={() => onChange(p.id)} />
            <span>
              {p.title}
              <span className="block font-normal text-zinc-700 dark:text-zinc-300">{p.desc}</span>
            </span>
          </label>
        ))}
      </div>
      <p className={hint}>음역에 맞지 않으면 자동으로 다른 배치로 바꾸고, 가이드 화면에서 알려 드려요.</p>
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
  if ((r.low === "") !== (r.high === "")) return "가장 낮은 음과 높은 음을 둘 다 정하거나, 둘 다 “정하지 않음”으로 두세요.";
  if (r.low !== "" && Number(r.low) >= Number(r.high)) return "가장 낮은 음이 가장 높은 음보다 낮아야 해요.";
  return null;
}

export function toRange(r: RangeInput): [number, number] | null {
  return r.low === "" || r.high === "" ? null : [Number(r.low), Number(r.high)];
}

export function RangesStep({
  singers,
  value,
  voiceTypes,
  onChange,
}: {
  singers: number;
  value: RangeInput[];
  voiceTypes: Array<VoiceType | null>;
  onChange: (v: RangeInput[]) => void;
}) {
  const set = (i: number, patch: Partial<RangeInput>) => onChange(value.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-semibold">가수별 편한 음역 (선택)</legend>
      <p className={hint}>입력한 음역이 가장 우선이에요. “정하지 않음”이면 고른 성부의 기본 음역, 성부도 모르면 파트 위치별 기본 음역을 써요.</p>
      {Array.from({ length: singers }, (_, i) => {
        const r = value[i] ?? { low: "", high: "" };
        const err = rangeError(r);
        const vt = voiceTypes[i];
        return (
          <div key={i} className="flex flex-wrap items-center gap-3">
            <span className="flex w-24 items-center gap-2 text-base font-medium">
              <span aria-hidden="true" className="inline-block h-4 w-4 rounded-sm" style={{ background: partColor(i) }} />
              가수 {i + 1}
            </span>
            <label className="flex items-center gap-2 text-base">
              가장 낮은 음
              <select className={select} value={r.low} onChange={(e) => set(i, { low: e.target.value })}>
                <option value="" className="text-black">정하지 않음</option>
                {MIDI_CHOICES.map((m) => (
                  <option key={m} value={m} className="text-black">{midiToName(m)}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-base">
              가장 높은 음
              <select className={select} value={r.high} onChange={(e) => set(i, { high: e.target.value })}>
                <option value="" className="text-black">정하지 않음</option>
                {MIDI_CHOICES.map((m) => (
                  <option key={m} value={m} className="text-black">{midiToName(m)}</option>
                ))}
              </select>
            </label>
            {r.low === "" && vt && (
              <span className={hint}>
                비우면 {midiToName(VOICE_TYPE_RANGES[vt][0])}–{midiToName(VOICE_TYPE_RANGES[vt][1])}
              </span>
            )}
            {err && (
              <p role="alert" className="w-full text-base text-red-800 dark:text-red-300">
                가수 {i + 1}: {err}
              </p>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
