import {
  ROLE_DESCRIPTION_MAX_LENGTH,
  ROLE_NAME_MAX_LENGTH,
} from "../../../constants";
import error from "../../../../errorResponse.json";
import * as v from "valibot";

export interface CreateRoleArgs {
  name?: string;
  description?: string | null;
  permissions?: string[];
}

/**
 * Request body schema for creating a role.
 *
 * `name` may be omitted or null (legacy clients send no body), in which case
 * it falls back to `"new role"`. When provided, it must be non-empty after
 * trimming (`ROLE_NAME_MISSING`) and at most `ROLE_NAME_MAX_LENGTH` code
 * points (`NAME_TOO_LONG`). `description` and `permissions` are optional and
 * default to no description and an empty permissions list.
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
  description: v.optional(
    v.nullable(
      v.pipe(
        v.string(),
        v.trim(),
        v.maxCodePoints(ROLE_DESCRIPTION_MAX_LENGTH, "DESCRIPTION_TOO_LONG"),
      ),
    ),
  ),
  permissions: v.optional(v.array(v.string()), []),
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
  description: v.optional(
    v.nullable(
      v.pipe(
        v.string("STRING_EXPECTED"),
        v.trim(),
        v.maxCodePoints(ROLE_DESCRIPTION_MAX_LENGTH, "DESCRIPTION_TOO_LONG"),
      ),
    ),
  ),
  permissions: v.optional(
    v.array(v.string("STRING_EXPECTED"), "ARRAY_EXPECTED"),
  ),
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
