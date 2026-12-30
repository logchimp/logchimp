import { describe, expect, test } from "vitest";

import { sanitizeUrl } from "./sanitizeUrl";

describe("sanitizeUrl", () => {
  test("returns a plain https URL as-is", () => {
    expect(sanitizeUrl("https://example.com/logo.png")).toBe(
      "https://example.com/logo.png",
    );
  });

  test("returns null for a javascript: URL", () => {
    expect(sanitizeUrl("javascript:alert(1)")).toBeNull();
  });

  test("normalizes injected garbage into an inert URL", () => {
    // The WHATWG URL parser percent-encodes quotes and spaces in the
    // path, so injected markup cannot survive as-is.
    expect(sanitizeUrl('https://example.com/x.png" onload="alert(1)')).toBe(
      "https://example.com/x.png%22%20onload=%22alert(1)",
    );
  });

  test.each([
    ["data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="],
    ["mailto:test@example.com"],
    ["ftp://example.com/logo.png"],
    ["javascript:alert(1)"],
    ["JAVASCRIPT:alert(1)"],
  ])("returns null for %s", (input) => {
    expect(sanitizeUrl(input)).toBeNull();
  });

  test("returns null for an empty string", () => {
    expect(sanitizeUrl("")).toBeNull();
  });

  test("returns null for non-URL text", () => {
    expect(sanitizeUrl("not a url")).toBeNull();
  });
});
