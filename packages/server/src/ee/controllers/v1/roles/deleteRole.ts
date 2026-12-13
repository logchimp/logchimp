import type { Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";
import database from "../../../../database";

// utils
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";

export async function deleteRole(
  req: Request<{ role_id: string }>,
  res: Response<components["schemas"]["GenericAPIErrorResponseBody"]>,
) {
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;
  const { role_id } = req.params;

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

  try {
    await database.transaction(async (trx) => {
      // unassign all permissions from the role
      await trx.delete().from("permissions_roles").where({
        role_id,
      });

      // unassign all users from the role
      await trx.delete().from("roles_users").where({
        role_id,
      });

      // delete the role itself
      await trx.delete().from("roles").where({
        id: role_id,
      });
    });

    res.sendStatus(204);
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
