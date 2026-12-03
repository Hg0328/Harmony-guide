"use client";

import { useMemo, useState } from "react";
import { songLibrary } from "@/data/songs";
import type { ThreeVoicePreset, UploadStatus } from "@/lib/types";
import { GuideView } from "./guide/GuideView";
import { PresetStep, RangesStep, SingerCountStep, rangeError, toRange, type RangeInput } from "./SingerOptions";
import { SourceStep, type SourceTab } from "./SourceStep";

type StepId = "source" | "singers" | "preset" | "ranges" | "guide";

const LABELS: Record<StepId, string> = {
  source: "Song",
  singers: "Singers",
  preset: "Layout",
  ranges: "Ranges",
  guide: "Guide",
};

const btnBase =
  "min-h-11 rounded-md px-5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50";

export function HarmonyApp() {
  const [step, setStep] = useState<StepId>("source");
  const [tab, setTab] = useState<SourceTab>("library");
  const [songId, setSongId] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [singers, setSingers] = useState(2);
  const [preset, setPreset] = useState<ThreeVoicePreset>("below");
  const [ranges, setRanges] = useState<RangeInput[]>(() =>
    Array.from({ length: 4 }, () => ({ low: "", high: "" })),
  );

  const melody = useMemo(() => {
    if (tab === "library") return songLibrary.find((s) => s.id === songId) ?? null;
    return upload?.state === "done" ? upload.melody : null;
  }, [tab, songId, upload]);

  const steps: StepId[] = singers === 3 ? ["source", "singers", "preset", "ranges", "guide"] : ["source", "singers", "ranges", "guide"];
  const idx = steps.indexOf(step);
  const rangeErrors = ranges.slice(0, singers).some((r) => rangeError(r) !== null);
  const canNext = step === "source" ? melody !== null : step === "ranges" ? !rangeErrors : true;

  const guideRanges = useMemo(() => ranges.slice(0, singers).map(toRange), [ranges, singers]);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Harmony Guide</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Pick or upload a song and get a harmony part for every singer.
        </p>
      </header>

      <nav aria-label="Progress">
        <ol className="flex flex-wrap gap-2 text-sm">
          {steps.map((s, i) => (
            <li
              key={s}
              aria-current={s === step ? "step" : undefined}
              className={`rounded-full border px-3 py-1 ${
                s === step
                  ? "border-blue-700 bg-blue-50 font-semibold text-blue-950 dark:bg-blue-950 dark:text-blue-100"
                  : i < idx
                    ? "border-zinc-400 text-zinc-700 dark:text-zinc-300"
                    : "border-zinc-300 text-zinc-500 dark:border-zinc-700"
              }`}
            >
              {i + 1}. {LABELS[s]}
            </li>
          ))}
        </ol>
      </nav>

      <main className="flex flex-col gap-6" id="main">
        {step === "source" && (
          <SourceStep tab={tab} onTab={setTab} songId={songId} onSong={setSongId} upload={upload} onUpload={setUpload} onFile={setUploadFile} />
        )}
        {step === "singers" && <SingerCountStep value={singers} onChange={setSingers} />}
        {step === "preset" && <PresetStep value={preset} onChange={setPreset} />}
        {step === "ranges" && <RangesStep singers={singers} value={ranges} onChange={setRanges} />}
        {step === "guide" && melody && (
          <GuideView
            melody={melody}
            singers={singers}
            preset={preset}
            ranges={guideRanges}
            backingFile={tab === "upload" ? uploadFile : null}
            onBack={() => setStep(steps[steps.length - 2])}
          />
        )}

        {step !== "guide" && (
          <div className="flex gap-3">
            {idx > 0 && (
              <button
                type="button"
                className={`${btnBase} border border-zinc-400 hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800`}
                onClick={() => setStep(steps[idx - 1])}
              >
                Back
              </button>
            )}
            <button
              type="button"
              disabled={!canNext}
              className={`${btnBase} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300`}
              onClick={() => setStep(steps[idx + 1])}
              data-testid="next"
            >
              {steps[idx + 1] === "guide" ? "Show guide" : "Next"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
