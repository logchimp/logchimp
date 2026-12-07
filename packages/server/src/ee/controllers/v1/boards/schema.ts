import * as v from "valibot";
import { isHexColorWithoutHash, sanitiseURL } from "../../../../helpers";
import { BOARD_NAME_MAX_LENGTH } from "../../../constants";

const upsertBoardEERequestBodySchema = v.object({
  // url: v.optional(v.pipe(v.string(), v.transform(sanitiseURL))),
  color: v.optional(
    v.pipe(
      v.string(),
      v.check(
        (value) => isHexColorWithoutHash(value),
        "INVALID_HEX_COLOR_CODE",
      ),
    ),
  ),
  view_voters: v.optional(v.boolean("BOOLEAN_EXPECTED")),
  display: v.optional(v.boolean("BOOLEAN_EXPECTED")),
});

export const createBoardEERequestBodySchema = v.object({
  name: v.optional(
    v.nullable(
      v.pipe(
        v.string(),
        v.trim(),
        // v.minLength(1, "NAME_MIN_LENGTH"),
        v.maxCodePoints(BOARD_NAME_MAX_LENGTH, "NAME_MAX_LENGTH"),
      ),
    ),
  ),
  url: v.nullish(v.pipe(v.string(), v.transform(sanitiseURL))),
  ...upsertBoardEERequestBodySchema.entries,
});

export const updateBoardEERequestBodySchema = v.object({
  name: v.message(
    v.pipe(
      v.optional(v.string(), ""),
      v.trim(),
      v.nonEmpty(),
      v.maxCodePoints(BOARD_NAME_MAX_LENGTH, "NAME_MAX_LENGTH"),
    ),
    "BOARD_NAME_MISSING",
  ),
  url: v.optional(
    v.message(
      v.pipe(v.string(), v.transform(sanitiseURL), v.nonEmpty()),
      "BOARD_URL_MISSING",
    ),
  ),
  ...upsertBoardEERequestBodySchema.entries,
});
