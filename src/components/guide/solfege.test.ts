import { describe, expect, it } from "vitest";
import { solfege } from "./solfege";

describe("solfege", () => {
  it("maps C major to 도레미", () => {
    expect([60, 62, 64, 65, 67, 69, 71, 72].map((m) => solfege(m, 0, "major"))).toEqual(["도", "레", "미", "파", "솔", "라", "시", "도"]);
  });
  it("is movable: G is 도 in G major, 라 is the tonic of A minor", () => {
    expect(solfege(67, 7, "major")).toBe("도");
    expect(solfege(69, 9, "minor")).toBe("라");
  });
  it("marks chromatic notes", () => {
    expect(solfege(61, 0, "major")).toBe("도#");
  });
});
