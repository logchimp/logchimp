import { describe, expect, it } from "vitest";

import { getQueryParam, isHexColorWithoutHash } from "./func";

describe("getQueryParam", () => {
  it("returns a single string value", () => {
    expect(getQueryParam("hello")).toBe("hello");
  });

  it("returns the first element of an array", () => {
    expect(getQueryParam(["first", "second", "third"])).toBe("first");
  });

  it("returns undefined for undefined", () => {
    expect(getQueryParam(undefined)).toBeUndefined();
  });

  it("returns an empty string as-is", () => {
    expect(getQueryParam("")).toBe("");
  });

  it("returns the first element of a single-element array", () => {
    expect(getQueryParam(["only"])).toBe("only");
  });

  it("returns an empty first element instead of falling through", () => {
    expect(getQueryParam(["", "second"])).toBe("");
  });

  it("returns undefined for an empty array", () => {
    expect(getQueryParam([])).toBeUndefined();
  });

  it("returns undefined for null", () => {
    expect(getQueryParam(null)).toBeUndefined();
  });

  it("returns undefined when the first array element is null", () => {
    expect(getQueryParam([null, "second"])).toBeUndefined();
  });
});

describe("isHexColorWithoutHash", () => {
  it.each([
    "abc",
    "ABC",
    "aBc",
    "123",
    "0f0",
    "abcd",
    "ABCD",
    "a1B2",
    "1234",
    "abcdef",
    "ABCDEF",
    "aBcDeF",
    "123456",
    "1a2B3c",
    "ff00aa",
  ])("accepts %s", (value) => {
    expect(isHexColorWithoutHash(value)).toBe(true);
  });

  it.each([
    "#abc",
    "#abcd",
    "#abcdef",
    "#ABCDEF",
    "#123456",
    "a",
    "abcde",
    "abcdef0",
    "abcdef123",
    "abcdefg",
    "ab",
    "abcdef12",
    "",
    "ggg",
    "xyz",
    "12g",
    "abcdeg",
    "ab cd",
    "abc!",
    " abc",
    "abc ",
  ])("rejects %s", (value) => {
    expect(isHexColorWithoutHash(value)).toBe(false);
  });

  it.each([
    ["number", 123],
    ["number", 123456],
    ["zero", 0],
    ["boolean", true],
    ["boolean", false],
    ["null", null],
    ["undefined", undefined],
    ["object", {}],
    ["array", ["abc"]],
  ])("rejects non-string value of type %s", (_label, value) => {
    expect(isHexColorWithoutHash(value)).toBe(false);
  });
});
