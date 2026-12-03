import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { UploadStatus } from "@/lib/types";
import { isAudioFile, normalizeProgress } from "./progress";
import { UploadStatusView } from "./UploadStatusView";

describe("normalizeProgress", () => {
  it("accepts fractions and percentages, clamps, handles NaN", () => {
    expect(normalizeProgress(0.5)).toBe(0.5);
    expect(normalizeProgress(42)).toBe(0.42);
    expect(normalizeProgress(250)).toBe(1);
    expect(normalizeProgress(-1)).toBe(0);
    expect(normalizeProgress(Number.NaN)).toBe(0);
  });
});

describe("isAudioFile", () => {
  it("uses MIME type, falling back to extension", () => {
    expect(isAudioFile({ type: "audio/mpeg", name: "a.mp3" })).toBe(true);
    expect(isAudioFile({ type: "image/png", name: "a.mp3" })).toBe(false);
    expect(isAudioFile({ type: "", name: "take1.WAV" })).toBe(true);
    expect(isAudioFile({ type: "", name: "notes.txt" })).toBe(false);
  });
});

describe("UploadStatusView", () => {
  const render = (status: UploadStatus) =>
    renderToStaticMarkup(<UploadStatusView status={status} fileName="take1.wav" onReset={() => {}} onUse={() => {}} />);

  it("renders every UploadStatus state", () => {
    expect(render({ state: "uploading" })).toContain('data-state="uploading"');

    const extracting = render({ state: "extracting", progress: 0.3 });
    expect(extracting).toContain('data-state="extracting"');
    expect(extracting).toContain("30%");

    const done = render({
      state: "done",
      melody: { id: "u1", title: "take1", source: "upload", notes: [{ startSec: 0, durationSec: 1, midi: 60 }] },
    });
    expect(done).toContain('data-state="done"');
    expect(done).toContain("Use this melody");
    expect(done).toContain("Not detected");

    const error = render({ state: "error", message: "extractMelody not implemented yet (take1.wav)" });
    expect(error).toContain('role="alert"');
    expect(error).toContain("not implemented yet");
  });
});
