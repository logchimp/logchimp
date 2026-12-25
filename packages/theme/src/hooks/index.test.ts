import { describe, expect, it } from "vitest";

import { useTrim } from "./index";

describe("useTrim", () => {
  it("returns an empty string for empty input", () => {
    expect(useTrim("", 5)).toBe("");
    expect(useTrim("", 5, "...")).toBe("");
  });

  it("returns an empty string for falsy input", () => {
    expect(useTrim(undefined as unknown as string, 5, "...")).toBe("");
    expect(useTrim(null as unknown as string, 5, "...")).toBe("");
  });

  it("trims a string shorter than size without appending the trail", () => {
    expect(useTrim("hello", 10)).toBe("hello");
    expect(useTrim("  hello  ", 10, "...")).toBe("hello");
  });

  it("slices, trims, and appends the trail for a longer string when provided", () => {
    expect(useTrim("hello world", 5, "...")).toBe("hello...");
    // The slice introduces trailing whitespace that must be trimmed
    // before the trail is appended.
    expect(useTrim("hello world", 6, "...")).toBe("hello...");
    expect(useTrim("  hello world", 7, "...")).toBe("hello...");
  });

  it("slices and trims a longer string without appending a trail when not provided", () => {
    expect(useTrim("hello world", 5)).toBe("hello");
    expect(useTrim("hello world", 6)).toBe("hello");
  });

  it("does not append the trail for an exact-length string", () => {
    expect(useTrim("hello", 5, "...")).toBe("hello");
    expect(useTrim("hello", 5)).toBe("hello");
    expect(useTrim(" hello", 6, "...")).toBe("hello");
  });

  it("returns only the trail for a size of zero", () => {
    expect(useTrim("hello", 0, "...")).toBe("...");
    expect(useTrim("hello", 0)).toBe("");
  });

  it("returns an empty string for whitespace-only input", () => {
    expect(useTrim("   ", 5, "...")).toBe("");
    expect(useTrim("\t\n ", 10)).toBe("");
  });

  it("treats an empty trail the same as no trail", () => {
    expect(useTrim("hello world", 5, "")).toBe("hello");
  });

  it("uses JavaScript slice semantics for a negative size", () => {
    // slice(0, -1) drops the last character of the input.
    expect(useTrim("hello", -1)).toBe("hell");
  });
});
