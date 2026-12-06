import { describe, expect, it } from "vitest";
import { scoreFileName } from "./export";

describe("scoreFileName", () => {
  it("keeps Korean and appends singer count and parts", () => {
    expect(scoreFileName("반짝반짝 작은 별", ["가수 1 · 멜로디", "가수 2 · 3도 아래", "가수 3 · 베이스"])).toBe(
      "반짝반짝작은별_3명_멜로디+3도아래+베이스.pdf",
    );
  });
  it("replaces characters file systems reject and never returns an empty stem", () => {
    expect(scoreFileName('a/b:c*?"', ["가수 1 · 멜로디"])).toBe("a_b_c_1명_멜로디.pdf");
    expect(scoreFileName("", ["x"]).startsWith("악보_")).toBe(true);
  });
});
