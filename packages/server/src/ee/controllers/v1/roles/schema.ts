import {
  ROLE_DESCRIPTION_MAX_LENGTH,
  ROLE_NAME_MAX_LENGTH,
} from "../../../constants";
import error from "../../../../errorResponse.json";
import * as v from "valibot";

const rolePermissionsSchema = v.array(
  v.string("STRING_EXPECTED"),
  "ARRAY_EXPECTED",
);

const upsertRoleRequestBodySchema = v.object({
  description: v.optional(
    v.nullable(
      v.pipe(
        v.string("STRING_EXPECTED"),
        v.trim(),
        v.maxCodePoints(ROLE_DESCRIPTION_MAX_LENGTH, "DESCRIPTION_TOO_LONG"),
      ),
    ),
  ),
  permissions: v.optional(rolePermissionsSchema),
});

/**
 * Request body schema for creating a role.
 *
 * `name` may be omitted or null (legacy clients send no body), in which case
 * it falls back to `"new role"`.
 */
export const createRoleEERequestBodySchema = v.object({
  name: v.pipe(
    v.optional(
      v.nullable(
        v.message(
          v.pipe(
            v.string(),
            v.trim(),
            v.nonEmpty(),
            v.maxCodePoints(ROLE_NAME_MAX_LENGTH, "NAME_TOO_LONG"),
          ),
          "ROLE_NAME_MISSING",
        ),
      ),
      "new role",
    ),
    v.transform((value) => value ?? "new role"),
  ),
  ...upsertRoleRequestBodySchema.entries,
  permissions: v.optional(rolePermissionsSchema, []),
});

/**
 * Request body schema for updating a role.
 */
export const updateRoleEERequestBodySchema = v.object({
  name: v.message(
    v.pipe(
      v.optional(v.string(), ""),
      v.trim(),
      v.nonEmpty(),
      v.maxCodePoints(ROLE_NAME_MAX_LENGTH, "NAME_TOO_LONG"),
    ),
    "ROLE_NAME_MISSING",
  ),
  ...upsertRoleRequestBodySchema.entries,
});

/**
 * Maps valibot issue codes to human-readable messages from `errorResponse.json`
 */
export const schemaBodyErrorMap: Record<string, string> = {
  ROLE_NAME_MISSING: error.api.roles.nameMissing,
  NAME_TOO_LONG: error.api.roles.nameTooLong,
  DESCRIPTION_TOO_LONG: error.api.roles.descriptionTooLong,
  STRING_EXPECTED: error.general.stringValue,
  ARRAY_EXPECTED: error.general.arrayValue,
};
