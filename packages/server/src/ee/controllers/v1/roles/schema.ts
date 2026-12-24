import {
  ROLE_DESCRIPTION_MAX_LENGTH,
  ROLE_NAME_MAX_LENGTH,
} from "../../../constants";
import error from "../../../../errorResponse.json";
import * as v from "valibot";

/**
 * Request body schema for updating a role.
 *
 * `name` is required (missing / empty / whitespace-only / non-string all fail
 * with `ROLE_NAME_MISSING`) and capped at `ROLE_NAME_MAX_LENGTH` code points
 * (`NAME_TOO_LONG`). `description` is optional and nullable, capped at
 * `ROLE_DESCRIPTION_MAX_LENGTH` code points (`DESCRIPTION_TOO_LONG`).
 * `permissions` is deliberately loose here: it is an optional array of strings
 * and every element is validated as a known permission downstream by
 * `RoleIdService` / `PermissionService`, so this schema only rejects a
 * non-array value.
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
        v.string(),
        v.trim(),
        v.maxCodePoints(ROLE_DESCRIPTION_MAX_LENGTH, "DESCRIPTION_TOO_LONG"),
      ),
    ),
  ),
  permissions: v.optional(v.array(v.string())),
});

/**
 * Maps valibot issue codes to human-readable messages from
 * `errorResponse.json` (same shape as the boards/roadmap controllers).
 */
export const schemaBodyErrorMap: Record<string, string | undefined> = {
  ROLE_NAME_MISSING: error.api.roles.nameMissing,
  NAME_TOO_LONG: error.api.roles.nameTooLong,
  DESCRIPTION_TOO_LONG: error.api.roles.descriptionTooLong,
};
