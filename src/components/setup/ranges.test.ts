import { describe, expect, it } from "vitest";
import { isValidRange, RANGE_CEIL, RANGE_FLOOR, toRequestRanges } from "./ranges";

describe("toRequestRanges", () => {
  it("omits ranges when nobody set one", () => {
    expect(toRequestRanges([null, null, null, null], 3)).toBeUndefined();
  });
  it("fills unspecified singers with the full span", () => {
    expect(toRequestRanges([null, [55, 67], null, [40, 50]], 3)).toEqual([
      [RANGE_FLOOR, RANGE_CEIL],
      [55, 67],
      [RANGE_FLOOR, RANGE_CEIL],
    ]);
  });
  it("ignores ranges of singers beyond the count", () => {
    expect(toRequestRanges([null, null, [40, 50]], 2)).toBeUndefined();
  });
});

describe("isValidRange", () => {
  it("requires low < high", () => {
    expect(isValidRange(null)).toBe(true);
    expect(isValidRange([50, 60])).toBe(true);
    expect(isValidRange([60, 60])).toBe(false);
    expect(isValidRange([62, 60])).toBe(false);
  });
});
