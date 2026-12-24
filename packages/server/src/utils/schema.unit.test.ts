import { describe, expect, test } from "vitest";
import * as v from "valibot";

import { clearable } from "./schema";

const inner = v.pipe(v.string(), v.minLength(3, "TOO_SHORT"));
const schema = v.object({ field: clearable(inner) });

describe("clearable", () => {
  test("absent key stays absent", () => {
    const result = v.safeParse(schema, {});

    expect(result.success).toBe(true);
    if (result.success) {
      expect("field" in result.output).toBe(false);
      expect(result.output).toEqual({});
    }
  });

  test("null becomes null", () => {
    const result = v.safeParse(schema, { field: null });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ field: null });
    }
  });

  test("empty string becomes null", () => {
    const result = v.safeParse(schema, { field: "" });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ field: null });
    }
  });

  test("valid string passes through", () => {
    const result = v.safeParse(schema, { field: "hello" });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ field: "hello" });
    }
  });

  test("invalid string fails with inner schema message", () => {
    const result = v.safeParse(schema, { field: "ab" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues[0]?.message).toBe("TOO_SHORT");
    }
  });

  test("non-string value fails", () => {
    const result = v.safeParse(schema, { field: 42 });

    expect(result.success).toBe(false);
  });
});
