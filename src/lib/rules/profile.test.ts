import { describe, expect, it } from "vitest";
import { avatarError, AVATAR_MAX_CHARS } from "./profile";
import { nextNumberError } from "./numbering";

describe("profile photo", () => {
  it("accepts a webp data url and removal", () => {
    expect(avatarError("data:image/webp;base64,AAAA")).toBeNull();
    expect(avatarError(null)).toBeNull();
  });
  it("rejects other types and oversize photos", () => {
    expect(avatarError("data:image/svg+xml;base64,AAAA")).toMatch(/JPG/);
    expect(avatarError("data:image/png;base64," + "A".repeat(AVATAR_MAX_CHARS))).toMatch(/too large/);
  });
});

describe("number series", () => {
  it("only moves forward", () => {
    expect(nextNumberError(412, 412)).toMatch(/413 or higher/);
    expect(nextNumberError(412, 413)).toBeNull();
    expect(nextNumberError(0, 0.5)).toMatch(/whole number/);
  });
});
