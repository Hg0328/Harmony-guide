"use client";

import { useId, useRef, useState } from "react";
import { extractMelody } from "@/lib/audio";
import { MAX_DURATION_SEC, MAX_FILE_BYTES } from "@/lib/audio/constants";
import type { Melody, UploadStatus } from "@/lib/types";

interface Props {
  status: UploadStatus | null;
  onStatus: (s: UploadStatus | null) => void;
  /** Called with the uploaded file once extraction succeeds, so the guide can play it as backing audio. */
  onFile?: (file: File | null) => void;
}

const STEPS: Array<{ state: UploadStatus["state"]; label: string }> = [
  { state: "uploading", label: "파일 읽는 중" },
  { state: "extracting", label: "멜로디 뽑는 중" },
  { state: "done", label: "완료" },
  { state: "error", label: "오류" },
];

function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  return `멜로디를 뽑지 못했어요: ${raw}`;
}

export function UploadPanel({ status, onStatus, onFile }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const uid = useId();

  async function handleFile(file: File) {
    setFileName(file.name);
    onFile?.(null);
    onStatus({ state: "uploading" });
    if (!file.type.startsWith("audio/")) {
      onStatus({ state: "error", message: `"${file.name}"은(는) 오디오 파일이 아니에요 (형식: ${file.type || "알 수 없음"}).` });
      return;
    }
    try {
      await file.arrayBuffer(); // confirms the browser can read the file before extraction starts
      onStatus({ state: "extracting", progress: 0 });
      const melody: Melody = await extractMelody(file, (progress) =>
        onStatus({ state: "extracting", progress: Math.max(0, Math.min(1, progress)) }),
      );
      onFile?.(file);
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
        <p className="text-base">오디오 파일을 여기로 끌어다 놓거나,</p>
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
          className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-zinc-500 px-4 text-base font-medium focus-within:outline-2 focus-within:outline-blue-600 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          파일 선택
        </label>
        <p className="text-base text-zinc-700 dark:text-zinc-300" data-testid="upload-guidance">
          지원 형식: MP3, WAV, M4A(AAC), OGG, FLAC 등 브라우저가 재생할 수 있는 오디오 파일이에요. 최대 {Math.round(MAX_FILE_BYTES / (1024 * 1024))}MB, {Math.round(MAX_DURATION_SEC / 60)}분까지 올릴 수 있어요. 노래가 또렷하게 들리는 음원일수록 멜로디가 정확해요.
        </p>
        {fileName && <p className="text-base text-zinc-700 dark:text-zinc-300">선택한 파일: {fileName}</p>}
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="업로드 진행 상황" data-testid="upload-steps">
        {STEPS.map((s) => {
          const active = current === s.state;
          return (
            <li
              key={s.state}
              aria-current={active ? "step" : undefined}
              data-state={s.state}
              data-active={active}
              className={`rounded-md border px-3 py-2 text-base ${
                active
                  ? s.state === "error"
                    ? "border-red-700 bg-red-50 font-semibold text-red-900 dark:bg-red-950 dark:text-red-100"
                    : "border-blue-700 bg-blue-50 font-semibold text-blue-950 dark:bg-blue-950 dark:text-blue-100"
                  : "border-zinc-400 text-zinc-700 dark:border-zinc-600 dark:text-zinc-300"
              }`}
            >
              {s.label}
              {active && status?.state === "extracting" ? ` ${Math.round(status.progress * 100)}%` : ""}
            </li>
          );
        })}
      </ol>

      <div aria-live="polite" data-testid="upload-status">
        {status?.state === "uploading" && <p className="text-base">파일을 읽는 중…</p>}
        {status?.state === "extracting" && (
          <div>
            <label className="text-base" htmlFor={`${uid}-prog`}>
              멜로디 뽑는 중
            </label>
            <progress id={`${uid}-prog`} className="block w-full" max={1} value={status.progress} />
          </div>
        )}
        {status?.state === "done" && (
          <p className="text-base">
            음 {status.melody.notes.length}개를 뽑았어요
            {status.melody.key ? ` (${status.melody.key})` : ""}. 다음으로 가수 수를 정해 주세요.
          </p>
        )}
      </div>

      {status?.state === "error" && (
        <div role="alert" className="rounded-md border border-red-700 bg-red-50 p-4 text-red-900 dark:bg-red-950 dark:text-red-100" data-testid="upload-error">
          <h3 className="text-base font-semibold">올리지 못했어요</h3>
          <p className="mt-1 text-base">{status.message}</p>
          <button
            type="button"
            className="mt-3 min-h-11 rounded-md border border-red-800 px-4 text-base font-medium hover:bg-red-100 dark:hover:bg-red-900"
            onClick={() => {
              onStatus(null);
              setFileName(null);
              inputRef.current?.focus();
            }}
          >
            다른 파일 고르기
          </button>
        </div>
      )}
    </div>
  );
}
