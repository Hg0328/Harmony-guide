"use client";

import { songLibrary } from "@/data/songs";
import type { UploadStatus } from "@/lib/types";
import { UploadPanel } from "./UploadPanel";

export type SourceTab = "library" | "upload";

interface Props {
  tab: SourceTab;
  onTab: (t: SourceTab) => void;
  songId: string | null;
  onSong: (id: string) => void;
  upload: UploadStatus | null;
  onUpload: (s: UploadStatus | null) => void;
  onFile?: (file: File | null) => void;
}

export function SourceStep({ tab, onTab, songId, onSong, upload, onUpload, onFile }: Props) {
  const tabs: Array<{ id: SourceTab; label: string }> = [
    { id: "library", label: "기본 곡" },
    { id: "upload", label: "음원 올리기" },
  ];
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">어떤 곡으로 할까요?</h2>
      <div role="tablist" aria-label="곡 선택 방식" className="flex gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => onTab(t.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                const other = t.id === "library" ? "upload" : "library";
                onTab(other);
                document.getElementById(`tab-${other}`)?.focus();
              }
            }}
            className="min-h-11 rounded-md border border-zinc-500 px-5 text-base font-medium aria-selected:border-blue-700 aria-selected:bg-blue-50 aria-selected:font-semibold aria-selected:text-blue-950 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-500 dark:aria-selected:bg-blue-950 dark:aria-selected:text-blue-100"
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "library" ? (
        <div role="tabpanel" id="panel-library" aria-labelledby="tab-library">
          <fieldset>
            <legend className="mb-2 text-base text-zinc-700 dark:text-zinc-300">저작권이 없는 곡</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {songLibrary.map((s) => (
                <label
                  key={s.id}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-zinc-500 px-4 py-2 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:checked]:text-blue-950 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 dark:has-[:checked]:bg-blue-950 dark:has-[:checked]:text-blue-100"
                >
                  <input type="radio" name="song" value={s.id} checked={songId === s.id} onChange={() => onSong(s.id)} />
                  <span className="text-base">
                    <span className="font-medium">{s.title}</span>
                    <span className="block text-zinc-700 dark:text-zinc-300">{s.key}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      ) : (
        <div role="tabpanel" id="panel-upload" aria-labelledby="tab-upload">
          <UploadPanel status={upload} onStatus={onUpload} onFile={onFile} />
        </div>
      )}
    </div>
  );
}
