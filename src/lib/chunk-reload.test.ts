import { describe, expect, it } from "vitest";
import { isChunkError } from "./chunk-reload";

describe("isChunkError", () => {
  it("spots a page file that disappeared after an update", () => {
    expect(isChunkError(new Error("Failed to fetch dynamically imported module: https://x/assets/a-1.js"))).toBe(true);
    expect(isChunkError(new TypeError("error loading dynamically imported module"))).toBe(true);
    expect(isChunkError(new Error("Importing a module script failed."))).toBe(true);
  });
  it("ignores other errors", () => {
    expect(isChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkError(null)).toBe(false);
  });
});
