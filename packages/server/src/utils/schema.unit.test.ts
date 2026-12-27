import { describe, expect, test } from "vitest";
import * as v from "valibot";

import {
  clearable,
  formatValidationIssues,
  UNMAPPED_VALIDATION_ERROR_CODE,
} from "./schema";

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

describe("formatValidationIssues", () => {
  test("keeps a mapped error's code and uses its mapped message", () => {
    const result = v.safeParse(
      v.object({ field: v.string("STRING_EXPECTED") }),
      { field: 1 },
    );

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(
      formatValidationIssues(result.issues, {
        STRING_EXPECTED: "String value expected",
      }),
    ).toEqual([
      {
        field: "field",
        code: "STRING_EXPECTED",
        message: "String value expected",
      },
    ]);
  });

  test("uses INVALID_VALUE and Valibot's message for an unmapped issue", () => {
    const result = v.safeParse(v.object({ field: v.number() }), {
      field: "not a number",
    });

    expect(result.success).toBe(false);
    if (result.success) return;

    const [error] = formatValidationIssues(result.issues, {});

    expect(error).toEqual({
      field: "field",
      code: UNMAPPED_VALIDATION_ERROR_CODE,
      message: result.issues[0].message,
    });
    expect(error.code).not.toBe(error.message);
  });

  test("formats nested issue paths as dotted paths", () => {
    const result = v.safeParse(
      v.object({ permissions: v.array(v.string("STRING_EXPECTED")) }),
      { permissions: ["role:read", 1] },
    );

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(
      formatValidationIssues(result.issues, {
        STRING_EXPECTED: "String value expected",
      }),
    ).toEqual([
      {
        field: "permissions.1",
        code: "STRING_EXPECTED",
        message: "String value expected",
      },
    ]);
  });

  test("preserves a null field for an issue at the root value", () => {
    const result = v.safeParse(v.object({ field: v.string() }), null);

    expect(result.success).toBe(false);
    if (result.success) return;

    const [error] = formatValidationIssues(result.issues, {});

    expect(error).toEqual({
      field: null,
      code: UNMAPPED_VALIDATION_ERROR_CODE,
      message: result.issues[0].message,
    });
  });

  test("returns one error per issue in issue order with only three keys", () => {
    const result = v.safeParse(
      v.object({
        name: v.string("NAME_EXPECTED"),
        description: v.string("DESCRIPTION_EXPECTED"),
      }),
      { name: 1, description: false },
    );

    expect(result.success).toBe(false);
    if (result.success) return;

    const errors = formatValidationIssues(result.issues, {});

    expect(errors.map((error) => error.field)).toEqual(["name", "description"]);
    expect(errors).toHaveLength(2);
    for (const error of errors) {
      expect(Object.keys(error).sort()).toEqual(["code", "field", "message"]);
      expect(error.code).toBe(UNMAPPED_VALIDATION_ERROR_CODE);
      expect(error.message).not.toBe("");
      expect(error.code).not.toBe(error.message);
    }
  });

  test("maps custom issues raised through clearable", () => {
    const result = v.safeParse(
      v.object({
        field: clearable(v.pipe(v.string(), v.minLength(3, "TOO_SHORT"))),
      }),
      { field: "ab" },
    );

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(
      formatValidationIssues(result.issues, {
        TOO_SHORT: "Value is too short",
      }),
    ).toEqual([
      {
        field: "field",
        code: "TOO_SHORT",
        message: "Value is too short",
      },
    ]);
  });
});
