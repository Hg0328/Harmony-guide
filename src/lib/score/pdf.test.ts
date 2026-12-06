import { describe, expect, it } from "vitest";
import { jpegPagesToPdf } from "./pdf";

const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

describe("jpegPagesToPdf", () => {
  it("writes a header, one page object per image and a valid xref offset", () => {
    const pdf = jpegPagesToPdf([
      { jpeg: fakeJpeg, width: 100, height: 200 },
      { jpeg: fakeJpeg, width: 100, height: 100 },
    ]);
    const s = text(pdf);
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s).toContain("/Count 2");
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    const startxref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(startxref, startxref + 4)).toBe("xref");
    // every offset in the table points at "N 0 obj"
    const entries = [...s.slice(startxref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(s.slice(off, off + 8)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
});
