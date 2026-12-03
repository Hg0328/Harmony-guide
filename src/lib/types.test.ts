import { describe, expect, it } from "vitest";
import type { Melody } from "@/lib/types";

describe("@/ alias", () => {
  it("resolves @/lib/types in tests", () => {
    const m: Melody = { id: "t", title: "t", source: "library", notes: [] };
    expect(m.notes).toHaveLength(0);
  });
});
