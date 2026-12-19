import type { Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";
import * as v from "valibot";

import database from "../../../../database";
import * as cache from "../../../../cache";

// utils
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";
import { dateToISOString } from "../../../../helpers";
import { updateRoadmapEERequestBodySchema } from "./schema";

type ResponseBody =
  | components["schemas"]["UpdateRoadmapResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

const schemaBodyErrorMap = {
  ROADMAP_NAME_MISSING: error.api.roadmaps.nameMissing,
  ROADMAP_URL_MISSING: error.api.roadmaps.urlMissing,
  NAME_MAX_LENGTH: error.api.roadmaps.nameTooLong,
  INVALID_HEX_COLOR_CODE: error.general.invalidHexColorCode,
  BOOLEAN_EXPECTED: error.general.booleanValue,
};

export async function updateRoadmap(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["UpdateRoadmapRequestBody"]
  >,
  res: Response<ResponseBody>,
) {
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;

  const checkPermission = permissions.includes("roadmap:update");
  if (!checkPermission) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  const body = v.safeParse(updateRoadmapEERequestBodySchema, req.body);
  if (!body.success) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: body.issues.map((issue) => ({
        field: v.getDotPath(issue),
        message: schemaBodyErrorMap[issue.message]
          ? schemaBodyErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  // @ts-expect-error
  const id = (req.roadmap as components["schemas"]["RoadmapPrivate"]).id;
  // @ts-expect-error
  const roadmapUrl = (req.roadmap as components["schemas"]["RoadmapPrivate"])
    .url;
  const { name, url, color, display } = body.output;

  if (url && roadmapUrl !== url) {
    const urlExists = await database
      .select()
      .from("roadmaps")
      .where({
        url,
      })
      .first();
    if (urlExists) {
      res.status(409).send({
        message: error.api.roadmaps.urlExists,
        code: "ROADMAP_URL_EXISTS",
      });
      return;
    }
  }

  try {
    const roadmaps = await database
      .update({
        name,
        url,
        color,
        display,
        updated_at: new Date().toJSON(),
      })
      .from("roadmaps")
      .where({
        id,
      })
      .returning([
        "id",
        "name",
        "url",
        "color",
        "index",
        "display",
        "created_at",
      ]);

    if (cache.isActive) {
      try {
        await cache.valkey.del(`roadmap:public:${id}`);
      } catch (e) {
        logger.error({
          message: e,
        });
      }
    }

    const roadmap = roadmaps[0];

    res.status(200).send({
      roadmap: {
        ...roadmap,
        created_at: dateToISOString(roadmap.created_at),
      },
    });
  } catch (err) {
    logger.error({
      message: err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}
