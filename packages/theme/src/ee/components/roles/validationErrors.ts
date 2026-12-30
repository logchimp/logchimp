import type { FormFieldErrorType } from "../../../components/ui/input/formBaseProps";

export const ROLE_VALIDATION_FIELDS = ["name", "description"] as const;

export type RoleValidationField = (typeof ROLE_VALIDATION_FIELDS)[number];

export type RoleValidationErrors = Partial<
  Record<RoleValidationField, FormFieldErrorType>
>;

/**
 * Maps the API's `400 VALIDATION_ERROR` `errors[]` items into inline form
 * field errors. Unknown fields, malformed items and missing/empty messages
 * are ignored.
 */
export function mapRoleValidationErrors(errors: unknown): RoleValidationErrors {
  const mapped: RoleValidationErrors = {};
  if (!Array.isArray(errors)) return mapped;

  for (const item of errors) {
    if (!item || typeof item !== "object") continue;

    const { field, message } = item as {
      field?: unknown;
      message?: unknown;
    };

    if (
      typeof field !== "string" ||
      !ROLE_VALIDATION_FIELDS.includes(field as RoleValidationField)
    ) {
      continue;
    }

    if (typeof message !== "string" || !message.trim()) continue;

    mapped[field as RoleValidationField] = {
      show: true,
      message,
    };
  }

  return mapped;
}
