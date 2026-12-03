"use client";

import { useId, useRef, useState } from "react";
import { extractMelody } from "@/lib/audio";
import type { Melody, UploadStatus } from "@/lib/types";

interface Props {
  status: UploadStatus | null;
  onStatus: (s: UploadStatus | null) => void;
}

const STEPS: Array<{ state: UploadStatus["state"]; label: string }> = [
  { state: "uploading", label: "Uploading" },
  { state: "extracting", label: "Extracting melody" },
  { state: "done", label: "Done" },
  { state: "error", label: "Error" },
];

function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (raw.toLowerCase().includes("not implemented")) {
    return "Melody extraction is not available in this build yet (extractMelody is not implemented). Choose a song from the library instead.";
  }
  return `Melody extraction failed: ${raw}`;
}

export function UploadPanel({ status, onStatus }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const uid = useId();

  async function handleFile(file: File) {
    setFileName(file.name);
    onStatus({ state: "uploading" });
    if (!file.type.startsWith("audio/")) {
      onStatus({ state: "error", message: `"${file.name}" is not an audio file (type: ${file.type || "unknown"}).` });
      return;
    }
    try {
      await file.arrayBuffer(); // confirms the browser can read the file before extraction starts
      onStatus({ state: "extracting", progress: 0 });
      const melody: Melody = await extractMelody(file, (progress) =>
        onStatus({ state: "extracting", progress: Math.max(0, Math.min(1, progress)) }),
      );
      onStatus({ state: "done", melody });
    } catch (e) {
      onStatus({ state: "error", message: friendlyError(e) });
    }
  }

  function pick(files: FileList | null) {
    const f = files?.[0];
    if (f) void handleFile(f);
  }

  const busy = status?.state === "uploading" || status?.state === "extracting";
  const current = status?.state ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy) pick(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-3 rounded-lg border-2 border-dashed p-6 text-center ${
          dragging ? "border-blue-600 bg-blue-50 dark:bg-blue-950" : "border-zinc-400 dark:border-zinc-600"
        }`}
        data-testid="dropzone"
      >
        <p className="text-sm">Drag an audio file here, or</p>
        <input
          ref={inputRef}
          id={`${uid}-file`}
          type="file"
          accept="audio/*"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = "";
          }}
        />
        <label
          htmlFor={`${uid}-file`}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-zinc-500 px-4 text-sm font-medium focus-within:outline-2 focus-within:outline-blue-600 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Choose audio file
        </label>
        {fileName && <p className="text-sm text-zinc-600 dark:text-zinc-400">Selected: {fileName}</p>}
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Upload progress" data-testid="upload-steps">
        {STEPS.map((s) => {
          const active = current === s.state;
          return (
            <li
              key={s.state}
              aria-current={active ? "step" : undefined}
              data-state={s.state}
              data-active={active}
              className={`rounded-md border px-3 py-2 text-sm ${
                active
                  ? s.state === "error"
                    ? "border-red-700 bg-red-50 font-semibold text-red-900 dark:bg-red-950 dark:text-red-100"
                    : "border-blue-700 bg-blue-50 font-semibold text-blue-950 dark:bg-blue-950 dark:text-blue-100"
                  : "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
              }`}
            >
              {s.label}
              {active && status?.state === "extracting" ? ` ${Math.round(status.progress * 100)}%` : ""}
            </li>
          );
        })}
      </ol>

      <div aria-live="polite" data-testid="upload-status">
        {status?.state === "uploading" && <p>Reading the file…</p>}
        {status?.state === "extracting" && (
          <div>
            <label className="text-sm" htmlFor={`${uid}-prog`}>
              Extracting melody
            </label>
            <progress id={`${uid}-prog`} className="block w-full" max={1} value={status.progress} />
          </div>
        )}
        {status?.state === "done" && (
          <p>
            Extracted {status.melody.notes.length} notes
            {status.melody.key ? ` in ${status.melody.key}` : ""}. Continue to choose the number of singers.
          </p>
        )}
      </div>

      {status?.state === "error" && (
        <div role="alert" className="rounded-md border border-red-700 bg-red-50 p-4 text-red-900 dark:bg-red-950 dark:text-red-100" data-testid="upload-error">
          <h3 className="font-semibold">Upload failed</h3>
          <p className="mt-1 text-sm">{status.message}</p>
          <button
            type="button"
            className="mt-3 min-h-11 rounded-md border border-red-800 px-4 text-sm font-medium hover:bg-red-100 dark:hover:bg-red-900"
            onClick={() => {
              onStatus(null);
              setFileName(null);
              inputRef.current?.focus();
            }}
          >
            Try another file
          </button>
        </div>
      )}
    </div>
  );
}
