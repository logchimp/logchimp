import type { Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import type {
  IApiErrorResponse,
  TCreateRoadmapResponseBody,
  IRoadmapPrivate,
  TPermission,
  ICreateRoadmapRequestBody,
} from "@logchimp/types";
import * as v from "valibot";

// database
import database from "../../../../database";

// utils
import {
  generateHexColor,
  generateNanoID as nanoid,
} from "../../../../helpers";
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";
import { createRoadmapEERequestBodySchema } from "./schema";

type ResponseBody = TCreateRoadmapResponseBody | IApiErrorResponse;

const createRoadmapSchemaBodyErrorMap = {
  NAME_MIN_LENGTH: "Roadmap name cannot be empty.",
  NAME_MAX_LENGTH: error.api.roadmaps.nameTooLong,
};

export async function create(
  req: Request<unknown, unknown, ICreateRoadmapRequestBody>,
  res: Response<ResponseBody>,
) {
  // @ts-expect-error
  const permissions = req.user.permissions as TPermission[];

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

  try {
    // get maximum index value of roadmap
    const roadmapIndex = await database.max("index").from("roadmaps").first();

    const createRoadmap = await database
      .insert({
        id: uuidv4(),
        name: body.output.name || "new roadmap",
        url: `new-roadmap-${nanoid(10)}`,
        color: generateHexColor(),
        index: roadmapIndex.max + 1,
      })
      .into("roadmaps")
      .returning<IRoadmapPrivate[]>([
        "id",
        "name",
        "url",
        "color",
        "index",
        "display",
        "created_at",
      ]);

    const roadmap = createRoadmap[0];

    res.status(201).send({ roadmap });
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
