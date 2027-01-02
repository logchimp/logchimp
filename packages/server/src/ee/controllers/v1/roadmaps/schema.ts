import * as v from "valibot";
import { ROADMAP_NAME_MAX_LENGTH } from "../../../constants";
import { isHexColorWithoutHash } from "../../../../helpers";

export const createRoadmapEERequestBodySchema = v.object({
  name: v.optional(
    v.nullable(
      v.pipe(
        v.string(),
        v.trim(),
        // v.minLength(1, "NAME_MIN_LENGTH"),
        v.maxCodePoints(ROADMAP_NAME_MAX_LENGTH, "NAME_MAX_LENGTH"),
      ),
    ),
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
  display: v.optional(v.boolean()),
});
