import { describe, expect, it } from "vitest";

import { mapRoleValidationErrors } from "./validationErrors";

describe("mapRoleValidationErrors", () => {
  it("maps known fields to inline field errors", () => {
    expect(
      mapRoleValidationErrors([
        {
          field: "name",
          message: "Role name missing",
          code: "ROLE_NAME_MISSING",
        },
        {
          field: "description",
          message: "Role description cannot be longer than 50 characters",
          code: "DESCRIPTION_TOO_LONG",
        },
      ]),
    ).toEqual({
      name: { show: true, message: "Role name missing" },
      description: {
        show: true,
        message: "Role description cannot be longer than 50 characters",
      },
    });
  });

  it.each([undefined, null, {}, "not-an-array", 123])(
    "returns no errors for missing/invalid errors array %j",
    (errors) => {
      expect(mapRoleValidationErrors(errors)).toEqual({});
    },
  );

  it("ignores errors with a null or empty message", () => {
    expect(
      mapRoleValidationErrors([
        { field: "name", message: null, code: "ROLE_NAME_MISSING" },
        {
          field: "description",
          message: "   ",
          code: "DESCRIPTION_TOO_LONG",
        },
      ]),
    ).toEqual({});
  });

  it("ignores unknown fields", () => {
    expect(
      mapRoleValidationErrors([
        {
          field: "permissions",
          message: "Unknown permission",
          code: "INVALID_PERMISSION",
        },
      ]),
    ).toEqual({});
  });

  it("ignores malformed items", () => {
    expect(mapRoleValidationErrors([null, "name", { field: 123 }])).toEqual({});
  });
});
