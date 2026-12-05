import { describe, expect, it } from "vitest";
import { spellMidi, vexKeySignature } from "./spelling";

describe("vexKeySignature", () => {
  it("parses key names", () => {
    expect(vexKeySignature("G major")).toBe("G");
    expect(vexKeySignature("F# minor")).toBe("F#m");
    expect(vexKeySignature("Bb major")).toBe("Bb");
    expect(vexKeySignature(undefined)).toBe("C");
    expect(vexKeySignature("nonsense")).toBe("C");
  });
});

describe("spellMidi", () => {
  it("spells scale tones with the key's accidentals", () => {
    expect(spellMidi(66, "G").key).toBe("f#/4");
    expect(spellMidi(70, "F").key).toBe("bb/4");
    expect(spellMidi(60, "C").key).toBe("c/4");
  });
  it("spells chromatic notes by the key's flat/sharp side", () => {
    expect(spellMidi(61, "C").key).toBe("c#/4");
    expect(spellMidi(61, "F").key).toBe("db/4");
  });
  it("computes the octave from MIDI", () => {
    expect(spellMidi(48, "C").key).toBe("c/3");
    expect(spellMidi(71, "C").key).toBe("b/4");
  });
});
