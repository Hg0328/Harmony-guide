import type { UploadStatus } from "@/lib/types";
import { formatTime } from "../guide/layout";
import { normalizeProgress } from "./progress";

interface UploadStatusViewProps {
  status: UploadStatus;
  fileName: string;
  onUse?: () => void;
  onReset?: () => void;
}

/** Renders every `UploadStatus` state. Pure, so it can be tested without a DOM. */
export function UploadStatusView({ status, fileName, onUse, onReset }: UploadStatusViewProps) {
  switch (status.state) {
    case "uploading":
      return (
        <div role="status" className="flex items-center gap-3 text-sm" data-state="uploading">
          <Spinner />
          <span>
            Uploading <strong className="break-all">{fileName}</strong>…
          </span>
        </div>
      );

    case "extracting": {
      const pct = Math.round(normalizeProgress(status.progress) * 100);
      return (
        <div role="status" className="flex flex-col gap-2 text-sm" data-state="extracting">
          <span>
            Finding the melody in <strong className="break-all">{fileName}</strong>… {pct}%
          </span>
          <progress
            value={pct}
            max={100}
            aria-label="Melody extraction progress"
            className="h-2 w-full accent-[var(--accent)]"
          />
        </div>
      );
    }

    case "done": {
      const m = status.melody;
      const last = m.notes.at(-1);
      const length = last ? last.startSec + last.durationSec : 0;
      return (
        <div role="status" className="flex flex-col gap-3 text-sm" data-state="done">
          <p>
            Melody found in <strong className="break-all">{fileName}</strong>.
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">Notes</dt>
            <dd>{m.notes.length}</dd>
            <dt className="text-muted">Length</dt>
            <dd>{formatTime(length)}</dd>
            <dt className="text-muted">Key</dt>
            <dd>{m.key ?? "Not detected"}</dd>
            <dt className="text-muted">Tempo</dt>
            <dd>{m.bpm ? `${Math.round(m.bpm)} BPM` : "Not detected"}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            {onUse && (
              <button
                type="button"
                onClick={onUse}
                disabled={m.notes.length === 0}
                className="h-10 rounded-full bg-accent px-4 font-medium text-accent-contrast disabled:opacity-50"
              >
                Use this melody
              </button>
            )}
            {onReset && (
              <button type="button" onClick={onReset} className="h-10 rounded-full border border-border px-4">
                Choose a different file
              </button>
            )}
          </div>
          {m.notes.length === 0 && <p className="text-danger">No notes were detected in this recording.</p>}
        </div>
      );
    }

    case "error":
      return (
        <div role="alert" className="flex flex-col gap-2 text-sm text-danger" data-state="error">
          <p className="font-medium">Couldn’t get a melody from {fileName || "this file"}.</p>
          <p className="break-words">{status.message}</p>
          <p className="text-muted">You can try another recording, or pick a song from the library instead.</p>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="h-10 self-start rounded-full border border-border px-4 text-foreground"
            >
              Try another file
            </button>
          )}
        </div>
      );
  }
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 animate-spin rounded-full border-2 border-border border-t-accent"
    />
  );
}
