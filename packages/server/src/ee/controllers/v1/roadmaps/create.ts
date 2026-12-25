import type { Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import type { components } from "@logchimp/api-ts-types";
import * as v from "valibot";

// database
import database from "../../../../database";

// utils
import {
  dateToISOString,
  generateHexColor,
  generateNanoID as nanoid,
} from "../../../../helpers";
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";
import { createRoadmapEERequestBodySchema } from "./schema";

type ResponseBody =
  | components["schemas"]["CreateRoadmapResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

const createRoadmapSchemaBodyErrorMap = {
  NAME_MIN_LENGTH: "Roadmap name cannot be empty.",
  NAME_MAX_LENGTH: error.api.roadmaps.nameTooLong,
  INVALID_HEX_COLOR_CODE: error.general.invalidHexColorCode,
  BOOLEAN_EXPECTED: error.general.booleanValue,
};

export async function create(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["CreateRoadmapRequestBody"]
  >,
  res: Response<ResponseBody>,
) {
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;

  const checkPermission = permissions.includes("roadmap:create");
  if (!checkPermission) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  const body = v.safeParse(createRoadmapEERequestBodySchema, req.body);
  if (!body.success) {
    res.status(400).send({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: body.issues.map((issue) => ({
        field: v.getDotPath(issue),
        message: createRoadmapSchemaBodyErrorMap[issue.message]
          ? createRoadmapSchemaBodyErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  const { name, url, color, display } = body.output;

  if (url) {
    const urlExists = await database("roadmaps")
      .select("id")
      .where({
        url,
      })
      .first();
    if (urlExists?.id) {
      res.status(409).send({
        message: error.api.roadmaps.urlExists,
        code: "ROADMAP_URL_EXISTS",
      });
      return;
    }
  }

  try {
    // get maximum index value of roadmap
    const roadmapIndex = await database
      .max<{ max: number }>("index")
      .from("roadmaps")
      .first();

    const createRoadmap = await database
      .insert({
        id: uuidv4(),
        name: name || "new roadmap",
        url: url || `new-roadmap-${nanoid(10)}`,
        color: color || generateHexColor(),
        display,
        index: (roadmapIndex?.max ?? 0) + 1,
      })
      .into("roadmaps")
      .returning([
        "id",
        "name",
        "url",
        "color",
        "index",
        "display",
        "created_at",
      ]);

    const roadmap = createRoadmap[0];

    res.status(201).send({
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
