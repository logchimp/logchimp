import * as v from "valibot";
import { BOARD_NAME_MAX_LENGTH } from "../../../constants";
import { isHexColorWithoutHash, sanitiseURL } from "../../../../helpers";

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
  display: v.optional(v.boolean("BOOLEAN_EXPECTED")),
});

export const updateBoardEERequestBodySchema = v.object({
  name: v.message(
    v.pipe(v.optional(v.string(), ""), v.trim(), v.nonEmpty()),
    "BOARD_NAME_MISSING",
  ),
  url: v.message(
    v.pipe(v.optional(v.string(), ""), v.transform(sanitiseURL), v.nonEmpty()),
    "BOARD_URL_MISSING",
  ),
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
