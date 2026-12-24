import { describe, expect, test } from "vitest";
import * as v from "valibot";

import { clearable } from "./schema";

const inner = v.pipe(v.string(), v.minLength(3, "TOO_SHORT"));
const schema = v.object({ field: clearable(inner) });

const trimmingInner = v.pipe(
  v.string(),
  v.transform((value) => value.trim()),
  v.minLength(3, "TOO_SHORT"),
);
const trimmingSchema = v.object({ field: clearable(trimmingInner) });

describe("clearable", () => {
  test("absent key stays absent", () => {
    const result = v.safeParse(schema, {});

    expect(result.success).toBe(true);
    if (result.success) {
      expect("field" in result.output).toBe(false);
      expect(result.output).toEqual({});
    }
  });

  test("explicit undefined is accepted", () => {
    const result = v.safeParse(schema, { field: undefined });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output.field).toBeUndefined();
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

  test("whitespace-only string is validated as a normal string", () => {
    const result = v.safeParse(schema, { field: "   " });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ field: "   " });
    }
  });

  test("returns the inner schema's transformed output", () => {
    const result = v.safeParse(trimmingSchema, { field: "  hello  " });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ field: "hello" });
    }
  });

  test("validates the inner schema's transformed value", () => {
    const result = v.safeParse(trimmingSchema, { field: "  ab  " });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues[0]?.message).toBe("TOO_SHORT");
    }
  });

  test("invalid string fails with inner schema message", () => {
    const result = v.safeParse(schema, { field: "ab" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues[0]?.message).toBe("TOO_SHORT");
    }
  });

  test.each([42, true, {}, []])("non-string value %j fails", (value) => {
    const result = v.safeParse(schema, { field: value });

    expect(result.success).toBe(false);
  });
});
