import type { Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";

import database from "../../database";
import logger from "../../utils/logger";
import error from "../../errorResponse.json";

// cache
import * as cache from "../../cache";
import { CACHE_KEYS } from "../../cache/keys";
import { DAY } from "../../cache/time";

type ResponseBody =
  | components["schemas"]["UpdateSiteSettingsLabsResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

/**
 * This API doesn't update the existing labs value
 * instead overrides the existing value with req.body.labs
 */
export async function updateLabs(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["UpdateSiteSettingsLabsRequestBody"]
  >,
  res: Response<ResponseBody>,
) {
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;
  const checkPermission = permissions.find(
    (item) => item === "settings:update",
  );
  if (!checkPermission) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  const labsObject: Partial<components["schemas"]["SiteSettingsLabs"]> = {};
  if (typeof req.body.voteOnBehalf === "boolean") {
    labsObject.voteOnBehalf = req.body.voteOnBehalf;
  }
  if (typeof req.body.commentSpamModeration === "boolean") {
    labsObject.commentSpamModeration = req.body.commentSpamModeration;
  }

  const labsStringify = JSON.stringify(labsObject);

  try {
    const response = await database
      .update({
        labs: database.raw("labs::jsonb || ?::jsonb", [labsStringify]),
      })
      .from("settings")
      .returning<
        Array<components["schemas"]["UpdateSiteSettingsLabsResponseBody"]>
      >(database.raw("labs::json"));

    const { labs } = response[0];
    if (cache.isActive) {
      try {
        await cache.valkey
          .multi()
          .set(CACHE_KEYS.LABS_SETTINGS, JSON.stringify(labs), "EX", 7 * DAY)
          .del(CACHE_KEYS.SITE_SETTINGS)
          .exec();
      } catch (err) {
        logger.error({ message: err });
      }
    }

    res.status(200).send({
      labs,
    });
  } catch (err) {
    logger.log({
      level: "error",
      message: err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}
