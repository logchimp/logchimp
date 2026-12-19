import type { Request, Response } from "express";
import type { components, operations } from "@logchimp/api-ts-types";

// services
import { RoleIdService } from "../../../services/roles/roles.service";

// utils
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";
import { ValidationError } from "../../../../utils/error";

export async function deleteRole(
  req: Request<operations["deleteRoleById"]["parameters"]["path"]>,
  res: Response<components["schemas"]["GenericAPIErrorResponseBody"]>,
) {
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;
  const checkPermission = permissions.includes("role:destroy");
  if (!checkPermission) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  // @ts-expect-error
  const reqRole = req?.role as components["schemas"]["RoleItem"];
  if (reqRole.isSystem) {
    res.status(403).send({
      message: error.api.roles.cannotDeleteSystemRole,
      code: "CANNOT_DELETE_SYSTEM_ROLE",
    });
    return;
  }

  const roleIdService = new RoleIdService(reqRole.id);

  try {
    await roleIdService.deleteRole();

    res.sendStatus(204);
  } catch (err) {
    if (
      err instanceof ValidationError &&
      err.code === "CANNOT_DELETE_SYSTEM_ROLE"
    ) {
      res.status(403).send({
        message: error.api.roles.cannotDeleteSystemRole,
        code: err.code,
      });
      return;
    }

    logger.error({
      message: err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}
