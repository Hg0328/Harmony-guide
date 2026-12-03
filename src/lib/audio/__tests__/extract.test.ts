import { describe, expect, it } from "vitest";
import { AudioExtractionError, MAX_FILE_BYTES, extractMelody } from "../index";

describe("extractMelody input validation", () => {
  it("rejects files larger than MAX_FILE_BYTES before decoding", async () => {
    const big = new Blob([new Uint8Array(MAX_FILE_BYTES + 1)]);
    await expect(extractMelody(big)).rejects.toMatchObject({
      name: "AudioExtractionError",
      code: "file-too-large",
    });
  });

  it("reports decode-failed when Web Audio is unavailable (Node)", async () => {
    const err = await extractMelody(new Blob([new Uint8Array(16)])).catch((e) => e);
    expect(err).toBeInstanceOf(AudioExtractionError);
    expect(err.code).toBe("decode-failed");
  });
});
