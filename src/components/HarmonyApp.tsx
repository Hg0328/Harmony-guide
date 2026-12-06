"use client";

import { useMemo, useState } from "react";
import { songLibrary } from "@/data/songs";
import type { VoiceType } from "@/lib/harmony";
import type { ThreeVoicePreset, UploadStatus } from "@/lib/types";
import { GuideView } from "./guide/GuideView";
import { PresetStep, RangesStep, SingerCountStep, rangeError, toRange, type RangeInput } from "./SingerOptions";
import { SourceStep, type SourceTab } from "./SourceStep";

type StepId = "source" | "singers" | "preset" | "ranges" | "guide";

const STEPS: StepId[] = ["source", "singers", "preset", "ranges", "guide"];

const LABELS: Record<StepId, string> = {
  source: "곡",
  singers: "가수",
  preset: "배치",
  ranges: "음역",
  guide: "가이드",
};

/** One line of guidance per step, shown under the step indicator. */
const GUIDANCE: Record<StepId, string> = {
  source: "부를 곡을 고르거나, 음원을 올려 멜로디를 뽑아요.",
  singers: "몇 명이 부르는지, 각자 어떤 성부인지 알려 주세요.",
  preset: "멜로디를 기준으로 화음 파트를 위·아래 어디에 둘지 정해요.",
  ranges: "각자 편하게 낼 수 있는 가장 낮은 음과 높은 음을 정해요. 모르면 비워 두세요.",
  guide: "파트별로 들어 보고, 악보 위에서 내 음을 확인해요.",
};

const btnBase =
  "min-h-11 rounded-md px-5 text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60";

export function HarmonyApp() {
  const [step, setStep] = useState<StepId>("source");
  const [tab, setTab] = useState<SourceTab>("library");
  const [songId, setSongId] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [singers, setSingers] = useState(2);
  const [preset, setPreset] = useState<ThreeVoicePreset>("below");
  const [voiceTypes, setVoiceTypes] = useState<Array<VoiceType | null>>([null, null, null, null]);
  const [ranges, setRanges] = useState<RangeInput[]>(() => Array.from({ length: 4 }, () => ({ low: "", high: "" })));

  const melody = useMemo(() => {
    if (tab === "library") return songLibrary.find((s) => s.id === songId) ?? null;
    return upload?.state === "done" ? upload.melody : null;
  }, [tab, songId, upload]);

  const idx = STEPS.indexOf(step);
  const rangeErrors = ranges.slice(0, singers).some((r) => rangeError(r) !== null);
  const canNext = step === "source" ? melody !== null : step === "ranges" ? !rangeErrors : true;

  const guideRanges = useMemo(() => ranges.slice(0, singers).map(toRange), [ranges, singers]);
  const guideVoiceTypes = useMemo(() => voiceTypes.slice(0, singers), [voiceTypes, singers]);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Harmony Guide</h1>
        <p className="text-base text-zinc-700 dark:text-zinc-300">곡을 고르면 가수마다 부를 화음 파트를 만들어 줘요.</p>
      </header>

      {/* Step indicator: plain elements (no list markup), so no environment can add a second number. */}
      <nav aria-label="진행 단계" data-testid="steps">
        <div className="flex flex-wrap gap-2">
          {STEPS.map((s, i) => (
            <span
              key={s}
              aria-current={s === step ? "step" : undefined}
              aria-label={`${STEPS.length}단계 중 ${i + 1}단계 ${LABELS[s]}${s === step ? ", 현재" : i < idx ? ", 완료" : ""}`}
              className={`rounded-full border px-3 py-1 text-base ${
                s === step
                  ? "border-blue-700 bg-blue-50 font-semibold text-blue-950 dark:bg-blue-950 dark:text-blue-100"
                  : i < idx
                    ? "border-zinc-500 text-zinc-800 dark:text-zinc-200"
                    : "border-zinc-400 text-zinc-700 dark:border-zinc-600 dark:text-zinc-300"
              }`}
            >
              <span aria-hidden="true">
                {i + 1} {LABELS[s]}
              </span>
            </span>
          ))}
        </div>
        <p className="mt-2 text-base text-zinc-800 dark:text-zinc-200" data-testid="step-guidance">
          {GUIDANCE[step]}
        </p>
      </nav>

      <main className="flex flex-col gap-6" id="main">
        {step === "source" && (
          <SourceStep tab={tab} onTab={setTab} songId={songId} onSong={setSongId} upload={upload} onUpload={setUpload} onFile={setUploadFile} />
        )}
        {step === "singers" && <SingerCountStep value={singers} onChange={setSingers} voiceTypes={voiceTypes} onVoiceTypes={setVoiceTypes} />}
        {step === "preset" && <PresetStep singers={singers} value={preset} onChange={setPreset} />}
        {step === "ranges" && <RangesStep singers={singers} value={ranges} voiceTypes={voiceTypes} onChange={setRanges} />}
        {step === "guide" && melody && (
          <GuideView
            melody={melody}
            singers={singers}
            preset={preset}
            ranges={guideRanges}
            voiceTypes={guideVoiceTypes}
            backingFile={tab === "upload" ? uploadFile : null}
            onBack={() => setStep(STEPS[STEPS.length - 2])}
          />
        )}

        {step !== "guide" && (
          <div className="flex gap-3">
            {idx > 0 && (
              <button
                type="button"
                className={`${btnBase} border border-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800`}
                onClick={() => setStep(STEPS[idx - 1])}
              >
                이전
              </button>
            )}
            <button
              type="button"
              disabled={!canNext}
              className={`${btnBase} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300`}
              onClick={() => setStep(STEPS[idx + 1])}
              data-testid="next"
            >
              {STEPS[idx + 1] === "guide" ? "가이드 보기" : "다음"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
