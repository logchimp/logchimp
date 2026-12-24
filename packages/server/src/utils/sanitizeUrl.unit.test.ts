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

  test("strips injected attributes and returns the clean URL", () => {
    expect(sanitizeUrl('https://example.com/x.png" onload="alert(1)')).toBe(
      "https://example.com/x.png",
    );
  });

  test("returns null for an empty string", () => {
    expect(sanitizeUrl("")).toBeNull();
  });

  test("returns null for non-URL text", () => {
    expect(sanitizeUrl("not a url")).toBeNull();
  });
});
