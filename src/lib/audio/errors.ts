export type AudioErrorCode =
  | "FILE_EMPTY"
  | "FILE_TOO_LARGE"
  | "DURATION_TOO_LONG"
  | "DECODE_FAILED"
  | "NO_MELODY_FOUND"
  | "UNSUPPORTED_ENVIRONMENT";

/** Error with a machine-readable code so the UI can pick a message. */
export class AudioError extends Error {
  readonly code: AudioErrorCode;

  constructor(code: AudioErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AudioError";
    this.code = code;
  }
}
