"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Melody } from "@/lib/types";
import { GuideView } from "./guide/GuideView";
import { DEFAULT_SINGERS, isValidRange, MAX_SINGERS, toRequestRanges, type SingerRange } from "./setup/ranges";
import { SingerSetup } from "./setup/SingerSetup";
import { SongLibrary } from "./SongLibrary";
import { UploadForm } from "./upload/UploadForm";

type Step = "source" | "setup" | "guide";
type SourceTab = "library" | "upload";

const STEPS: { id: Step; label: string }[] = [
  { id: "source", label: "Choose a song" },
  { id: "setup", label: "Singers" },
  { id: "guide", label: "Guide" },
];

export function HarmonyApp({ songs }: { songs: readonly Melody[] }) {
  const [step, setStep] = useState<Step>("source");
  const [tab, setTab] = useState<SourceTab>("library");
  const [melody, setMelody] = useState<Melody | null>(null);
  const [singers, setSingers] = useState(DEFAULT_SINGERS);
  const [ranges, setRanges] = useState<SingerRange[]>(() => Array.from({ length: MAX_SINGERS }, () => null));

  const requestRanges = useMemo(() => toRequestRanges(ranges, singers), [ranges, singers]);
  const rangesValid = ranges.slice(0, singers).every(isValidRange);

  // Move focus to the new step's heading so keyboard and screen-reader users land on it.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const chooseMelody = (m: Melody) => {
    setMelody(m);
    setStep("setup");
  };

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Progress">
        <ol className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
          {STEPS.map((s, i) => {
            const reachable = i <= stepIndex || (i === 1 && melody !== null) || (i === 2 && melody !== null && rangesValid);
            const current = s.id === step;
            return (
              <li key={s.id} className="flex items-center gap-2">
                {i > 0 && (
                  <span aria-hidden="true" className="text-muted">
                    /
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setStep(s.id)}
                  disabled={!reachable || current}
                  aria-current={current ? "step" : undefined}
                  className={`rounded px-1 ${current ? "font-semibold text-foreground" : "text-muted enabled:underline enabled:underline-offset-2"} disabled:cursor-default`}
                >
                  <span className="mr-1 tabular-nums">{i + 1}.</span>
                  {s.label}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {step === "source" && (
        <section aria-labelledby="step-heading" className="flex flex-col gap-4">
          <h2 id="step-heading" ref={headingRef} tabIndex={-1} className="font-serif text-2xl font-semibold">
            Choose a song
          </h2>
          <SourceTabs tab={tab} onChange={setTab} />
          <div
            role="tabpanel"
            id={`panel-${tab}`}
            aria-labelledby={`tab-${tab}`}
            tabIndex={0}
            className="rounded-lg focus-visible:outline-offset-4"
          >
            {tab === "library" ? (
              <SongLibrary songs={songs} selectedId={melody?.id} onSelect={chooseMelody} />
            ) : (
              <UploadForm onMelody={chooseMelody} />
            )}
          </div>
        </section>
      )}

      {step === "setup" && melody && (
        <section aria-labelledby="step-heading" className="flex flex-col gap-5">
          <div>
            <h2 id="step-heading" ref={headingRef} tabIndex={-1} className="font-serif text-2xl font-semibold">
              Who’s singing?
            </h2>
            <p className="text-sm text-muted">{melody.title}</p>
          </div>
          <SingerSetup
            melody={melody}
            singers={singers}
            ranges={ranges}
            onSingersChange={setSingers}
            onRangesChange={setRanges}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStep("source")}
              className="h-11 rounded-full border border-border px-5"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep("guide")}
              disabled={!rangesValid}
              className="h-11 rounded-full bg-accent px-5 font-medium text-accent-contrast disabled:opacity-50"
            >
              Show the guide
            </button>
          </div>
        </section>
      )}

      {step === "guide" && melody && (
        <div className="flex flex-col gap-4">
          <h2 ref={headingRef} tabIndex={-1} className="sr-only">
            Harmony guide
          </h2>
          <GuideView key={`${melody.id}-${singers}-${JSON.stringify(requestRanges ?? null)}`} melody={melody} singers={singers} ranges={requestRanges} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setStep("setup")} className="h-11 rounded-full border border-border px-5">
              Change singers
            </button>
            <button type="button" onClick={() => setStep("source")} className="h-11 rounded-full border border-border px-5">
              Pick another song
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const TABS: { id: SourceTab; label: string }[] = [
  { id: "library", label: "Library" },
  { id: "upload", label: "Upload" },
];

/** WAI-ARIA tabs with arrow-key navigation (automatic activation). */
function SourceTabs({ tab, onChange }: { tab: SourceTab; onChange: (t: SourceTab) => void }) {
  const refs = useRef<Record<SourceTab, HTMLButtonElement | null>>({ library: null, upload: null });

  const onKeyDown = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    const id = TABS[next].id;
    onChange(id);
    refs.current[id]?.focus();
  };

  return (
    <div role="tablist" aria-label="Song source" onKeyDown={onKeyDown} className="flex gap-1 border-b border-border">
      {TABS.map((t) => {
        const selected = t.id === tab;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`-mb-px h-11 border-b-2 px-4 text-sm font-medium ${
              selected ? "border-accent text-foreground" : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
