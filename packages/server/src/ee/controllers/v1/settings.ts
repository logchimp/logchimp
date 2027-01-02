import type { Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";

import logger from "../../../utils/logger";
import error from "../../../errorResponse.json";
import { WorkspaceService } from "../../services/workspace";
import type { IAuthenticationMiddlewareUser } from "../../../types";
import type { ILicenseGuardMiddleware } from "../../types";
import * as v from "valibot";
import {
  settingsErrorMap,
  updateSiteSettingsRequestBodySchema,
} from "../../../controllers/settings/schema";
import { SiteNameOrLogoRequiredError } from "../../../services/workspace/error";
import { workspaceRepository } from "../../../repository/workspace";

type GetSiteSettingsResponseBody =
  | components["schemas"]["GetSiteSettingsResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

const workspaceEE = new WorkspaceService();
const workspaceCERepository = new workspaceRepository();

export async function getSiteSettings(
  req: Request,
  res: Response<GetSiteSettingsResponseBody>,
) {
  try {
    // @ts-expect-error `req.user` is added by the auth middleware
    const user = req?.user as IAuthenticationMiddlewareUser | undefined;
    // @ts-expect-error `req.subscription` is added by the license middleware
    const subscription = req?.subscription as
      | ILicenseGuardMiddleware
      | undefined;
    const settings = await workspaceEE.GetSettings(user, subscription);

    res.status(200).send({
      settings: {
        ...settings,
      },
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

type ResponseBody =
  | components["schemas"]["UpdateSiteSettingsResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

export async function updateSettings(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["UpdateSiteSettingsRequestBody"]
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

  const body = v.safeParse(updateSiteSettingsRequestBodySchema, req.body);
  if (!body.success) {
    res.status(400).send({
      message: "Invalid body parameters",
      code: "VALIDATION_ERROR",
      errors: body.issues.map((issue) => ({
        field: v.getDotPath(issue),
        message: settingsErrorMap[issue.message]
          ? settingsErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  try {
    await workspaceCERepository.UpdateSettings(body.output);

    // @ts-expect-error `req.user` is added by the auth middleware
    const user = req?.user as IAuthenticationMiddlewareUser | undefined;
    // @ts-expect-error `req.subscription` is added by the license middleware
    const subscription = req?.subscription as
      | ILicenseGuardMiddleware
      | undefined;
    const settings = await workspaceEE.GetSettings(user, subscription);

    res.status(200).send({
      settings: {
        ...settings,
      },
    });
  } catch (err) {
    if (err instanceof SiteNameOrLogoRequiredError) {
      res.status(400).send({
        message: settingsErrorMap.SITE_NAME_OR_LOGO_REQUIRED,
        code: "SITE_NAME_OR_LOGO_REQUIRED",
      });
      return;
    }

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
