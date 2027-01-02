import * as v from "valibot";
import { ROADMAP_NAME_MAX_LENGTH } from "../../../constants";
import { isHexColorWithoutHash, sanitiseURL } from "../../../../helpers";

const upsertRoadmapEERequestBodySchema = v.object({
  color: v.optional(
    v.pipe(
      v.string(),
      v.check(
        (value) => isHexColorWithoutHash(value),
        "INVALID_HEX_COLOR_CODE",
      ),
    ),
  ),
  display: v.optional(v.boolean("BOOLEAN_EXPECTED")),
});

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
  url: v.nullish(v.pipe(v.string(), v.transform(sanitiseURL))),
  ...upsertRoadmapEERequestBodySchema.entries,
});

export const updateRoadmapEERequestBodySchema = v.object({
  name: v.message(
    v.pipe(
      v.optional(v.string(), ""),
      v.trim(),
      v.nonEmpty(),
      v.maxCodePoints(ROADMAP_NAME_MAX_LENGTH, "NAME_MAX_LENGTH"),
    ),
    "ROADMAP_NAME_MISSING",
  ),
  url: v.optional(
    v.message(
      v.pipe(v.string(), v.transform(sanitiseURL), v.nonEmpty()),
      "ROADMAP_URL_MISSING",
    ),
  ),
  ...upsertRoadmapEERequestBodySchema.entries,
});
