import type { Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import type { components } from "@logchimp/api-ts-types";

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
import { ROADMAP_NAME_MAX_LENGTH } from "../../../constants";

type ResponseBody =
  | components["schemas"]["CreateRoadmapResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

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

  let name: string | undefined;
  if (req.body?.name) {
    name = req.body.name.trim();
  }

  // count code points, the same way Postgres counts varchar length
  if (name && [...name].length > ROADMAP_NAME_MAX_LENGTH) {
    res.status(400).send({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: [
        {
          field: "name",
          message: error.api.roadmaps.nameTooLong,
          code: "ROADMAP_NAME_TOO_LONG",
        },
      ],
    });
    return;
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
        url: `new-roadmap-${nanoid(10)}`,
        color: generateHexColor(),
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
