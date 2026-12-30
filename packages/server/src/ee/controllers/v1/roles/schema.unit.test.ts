import { describe, expect, test } from "vitest";
import * as v from "valibot";

import {
  createRoleEERequestBodySchema,
  updateRoleEERequestBodySchema,
  schemaBodyErrorMap,
} from "./schema";
import {
  ROLE_DESCRIPTION_MAX_LENGTH,
  ROLE_NAME_MAX_LENGTH,
} from "../../../constants";

const parseCreate = (body: unknown) =>
  v.safeParse(createRoleEERequestBodySchema, body);

const parseUpdate = (body: unknown) =>
  v.safeParse(updateRoleEERequestBodySchema, body);

describe("createRoleEERequestBodySchema", () => {
  test("empty body defaults to new role and empty permissions", () => {
    const result = parseCreate({});

    expect(result.success).toBe(true);
    expect(result.output).toEqual({
      name: "new role",
      permissions: [],
    });
  });

  test("null name defaults to new role", () => {
    const result = parseCreate({ name: null });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({
      name: "new role",
      permissions: [],
    });
  });

  test("valid body passes through", () => {
    const result = parseCreate({
      name: "Support",
      description: "Handles support requests",
      permissions: ["role:read", "board:read"],
    });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({
      name: "Support",
      description: "Handles support requests",
      permissions: ["role:read", "board:read"],
    });
  });

  test("name and description are trimmed", () => {
    const result = parseCreate({
      name: "  Support  ",
      description: "  Handles support  ",
    });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({
      name: "Support",
      description: "Handles support",
      permissions: [],
    });
  });

  test.each([123, {}, "", "   "])(
    "invalid name %j fails with ROLE_NAME_MISSING",
    (name) => {
      const result = parseCreate({ name });

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("ROLE_NAME_MISSING");
    },
  );

  test(`name over ${ROLE_NAME_MAX_LENGTH} code points fails with NAME_TOO_LONG`, () => {
    const result = parseCreate({
      name: "a".repeat(ROLE_NAME_MAX_LENGTH + 1),
    });

    expect(result.success).toBe(false);
    expect(result.issues?.[0].message).toBe("NAME_TOO_LONG");
  });

  test("null description passes", () => {
    const result = parseCreate({ name: "Support", description: null });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({
      name: "Support",
      description: null,
      permissions: [],
    });
  });

  test("non-string description fails with STRING_EXPECTED", () => {
    const result = parseCreate({ name: "Support", description: 1 });

    expect(result.success).toBe(false);
    expect(result.issues?.[0].message).toBe("STRING_EXPECTED");
  });

  test(`description over ${ROLE_DESCRIPTION_MAX_LENGTH} code points fails with DESCRIPTION_TOO_LONG`, () => {
    const result = parseCreate({
      name: "Support",
      description: "a".repeat(ROLE_DESCRIPTION_MAX_LENGTH + 1),
    });

    expect(result.success).toBe(false);
    expect(result.issues?.[0].message).toBe("DESCRIPTION_TOO_LONG");
  });

  test.each(["role:read", {}, null])(
    "non-array permissions value %j fails with ARRAY_EXPECTED",
    (permissions) => {
      const result = parseCreate({ name: "Support", permissions });

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("ARRAY_EXPECTED");
    },
  );

  test("non-string permission item fails with STRING_EXPECTED", () => {
    const result = parseCreate({
      name: "Support",
      permissions: ["role:read", 1],
    });

    expect(result.success).toBe(false);
    expect(result.issues?.[0].message).toBe("STRING_EXPECTED");
    if (!result.success) {
      expect(v.getDotPath(result.issues[0])).toBe("permissions.1");
    }
  });

  test("array of arbitrary strings passes", () => {
    const permissions = ["role:read", "unknown:permission"];
    const result = parseCreate({ name: "Support", permissions });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({
      name: "Support",
      permissions,
    });
  });

  test("extra unknown keys are ignored", () => {
    const result = parseCreate({
      name: "Support",
      isSystem: true,
      id: "should-be-ignored",
    });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({
      name: "Support",
      permissions: [],
    });
  });

  test("maps every validation code emitted by the schema", () => {
    const invalidBodies = [
      { name: 123 },
      { name: "a".repeat(ROLE_NAME_MAX_LENGTH + 1) },
      { name: "Support", description: 1 },
      {
        name: "Support",
        description: "a".repeat(ROLE_DESCRIPTION_MAX_LENGTH + 1),
      },
      { name: "Support", permissions: "role:read" },
      { name: "Support", permissions: ["role:read", 1] },
    ];

    const errorCodes = invalidBodies.flatMap(
      (body) => parseCreate(body).issues?.map((issue) => issue.message) ?? [],
    );

    expect(errorCodes.length).toBeGreaterThan(0);
    for (const code of errorCodes) {
      expect(schemaBodyErrorMap).toHaveProperty(code);
      expect(schemaBodyErrorMap[code]).toEqual(expect.any(String));
    }
  });
});

describe("updateRoleEERequestBodySchema", () => {
  describe("name", () => {
    test.each([undefined, null, 123, {}, "", "   ", "\t\n "])(
      "invalid name %j fails with ROLE_NAME_MISSING",
      (name) => {
        const result = parseUpdate({ name });

        expect(result.success).toBe(false);
        expect(result.issues?.[0].message).toBe("ROLE_NAME_MISSING");
      },
    );

    test("missing name fails with ROLE_NAME_MISSING", () => {
      const result = parseUpdate({});

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("ROLE_NAME_MISSING");
    });

    test(`name over ${ROLE_NAME_MAX_LENGTH} code points fails with NAME_TOO_LONG`, () => {
      const result = parseUpdate({
        name: "a".repeat(ROLE_NAME_MAX_LENGTH + 1),
      });

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("NAME_TOO_LONG");
    });

    test(`name at ${ROLE_NAME_MAX_LENGTH} code points passes`, () => {
      const name = "a".repeat(ROLE_NAME_MAX_LENGTH);
      const result = parseUpdate({ name });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ name });
    });

    test("name is trimmed", () => {
      const result = parseUpdate({ name: "  Support  " });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ name: "Support" });
    });
  });

  describe("description", () => {
    test("omitted description passes", () => {
      const result = parseUpdate({ name: "Support" });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ name: "Support" });
    });

    test("null description passes", () => {
      const result = parseUpdate({ name: "Support", description: null });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ name: "Support", description: null });
    });

    test("non-string description fails with STRING_EXPECTED", () => {
      const result = parseUpdate({ name: "Support", description: 1 });

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("STRING_EXPECTED");
    });

    test("description is trimmed", () => {
      const result = parseUpdate({
        name: "Support",
        description: "  Handles support requests  ",
      });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        name: "Support",
        description: "Handles support requests",
      });
    });

    test(`description over ${ROLE_DESCRIPTION_MAX_LENGTH} code points fails with DESCRIPTION_TOO_LONG`, () => {
      const result = parseUpdate({
        name: "Support",
        description: "a".repeat(ROLE_DESCRIPTION_MAX_LENGTH + 1),
      });

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("DESCRIPTION_TOO_LONG");
    });
  });

  describe("permissions", () => {
    test.each(["role:read", {}, null])(
      "non-array value %j fails with ARRAY_EXPECTED",
      (permissions) => {
        const result = parseUpdate({ name: "Support", permissions });

        expect(result.success).toBe(false);
        expect(result.issues?.[0].message).toBe("ARRAY_EXPECTED");
      },
    );

    test("non-string permission item fails with STRING_EXPECTED", () => {
      const result = parseUpdate({
        name: "Support",
        permissions: ["role:read", 1],
      });

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("STRING_EXPECTED");
      if (!result.success) {
        expect(v.getDotPath(result.issues[0])).toBe("permissions.1");
      }
    });

    test("array of arbitrary strings passes", () => {
      const permissions = ["role:read", "unknown:permission"];
      const result = parseUpdate({ name: "Support", permissions });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ name: "Support", permissions });
    });
  });

  test("maps every validation code emitted by the schema", () => {
    const invalidBodies = [
      {},
      { name: "a".repeat(ROLE_NAME_MAX_LENGTH + 1) },
      {
        name: "Support",
        description: "a".repeat(ROLE_DESCRIPTION_MAX_LENGTH + 1),
      },
      { name: "Support", description: 1 },
      { name: "Support", permissions: "role:read" },
      { name: "Support", permissions: ["role:read", 1] },
    ];

    const errorCodes = invalidBodies.flatMap(
      (body) => parseUpdate(body).issues?.map((issue) => issue.message) ?? [],
    );

    expect(errorCodes.length).toBeGreaterThan(0);
    for (const code of errorCodes) {
      expect(schemaBodyErrorMap).toHaveProperty(code);
      expect(schemaBodyErrorMap[code]).toEqual(expect.any(String));
    }
  });
});
