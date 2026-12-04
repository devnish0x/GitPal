import { describe, expect, it } from "vitest";
import { EXTENSION_NAME } from "@/shared/constants";

describe("constants", () => {
  it("exposes the extension name", () => {
    expect(EXTENSION_NAME).toBe("LeetCode GitHub Sync");
  });
});
