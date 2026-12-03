"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import type { Melody, UploadStatus } from "@/lib/types";
import { extractWithProgress } from "./extract";
import { isAudioFile } from "./progress";
import { UploadStatusView } from "./UploadStatusView";

interface UploadFormProps {
  onMelody: (melody: Melody) => void;
}

/** Drag-and-drop / file-picker upload that runs melody extraction. */
export function UploadForm({ onMelody }: UploadFormProps) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const runRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState("");
  const [status, setStatus] = useState<UploadStatus | null>(null);

  const busy = status?.state === "uploading" || status?.state === "extracting";

  async function handleFile(file: File | undefined) {
    if (!file || busy) return;
    const run = ++runRef.current;
    const current = () => run === runRef.current;
    setFileName(file.name);

    if (!isAudioFile(file)) {
      setStatus({ state: "error", message: `“${file.type || file.name}” is not an audio file. Choose an audio recording (e.g. MP3, WAV, M4A).` });
      return;
    }

    setStatus({ state: "uploading" });
    try {
      const melody = await extractWithProgress(file, (p) => {
        if (current()) setStatus({ state: "extracting", progress: p });
      });
      if (current()) setStatus({ state: "done", melody });
    } catch (err) {
      if (current()) setStatus({ state: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }

  function reset() {
    runRef.current++;
    setStatus(null);
    setFileName("");
    if (inputRef.current) inputRef.current.value = "";
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files[0]);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = busy ? "none" : "copy";
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors focus-within:border-accent ${
          dragging ? "border-accent bg-accent/5" : "border-border bg-surface"
        } ${busy ? "opacity-60" : ""}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-8 text-muted" fill="none" stroke="currentColor" strokeWidth={1.5}>
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
        <p className="font-medium">
          Drop an audio file here, or{" "}
          <label htmlFor={inputId} className="cursor-pointer text-accent underline underline-offset-2">
            browse
          </label>
        </p>
        <p id={hintId} className="text-sm text-muted">
          A clear recording of one voice or instrument singing the tune works best.
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="audio/*"
          disabled={busy}
          aria-describedby={hintId}
          onChange={(e) => void handleFile(e.target.files?.[0])}
          className="sr-only"
        />
      </div>

      <div aria-live="polite">
        {status && (
          <div className="rounded-lg border border-border bg-surface p-4">
            <UploadStatusView
              status={status}
              fileName={fileName}
              onUse={status.state === "done" ? () => onMelody(status.melody) : undefined}
              onReset={busy ? undefined : reset}
            />
          </div>
        )}
      </div>
    </div>
  );
}
