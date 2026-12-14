import * as v from "valibot";
import { ROADMAP_NAME_MAX_LENGTH } from "../../../constants";

export const createRoadmapEERequestBodySchema = v.object({
  name: v.optional(
    v.nullable(
      v.pipe(
        v.string(),
        v.trim(),
        v.maxCodePoints(ROADMAP_NAME_MAX_LENGTH, "NAME_MAX_LENGTH"),
      ),
    ),
  ),
});
