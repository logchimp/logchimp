import type { Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";
import * as v from "valibot";

// utils
import error from "../../../../errorResponse.json";
import logger from "../../../../utils/logger";
import { RoleIdService } from "../../../services/roles/roles.service";
import { ValidationError } from "../../../../utils/error";
import { schemaBodyErrorMap, updateRoleEERequestBodySchema } from "./schema";

type ResponseBody =
  | components["schemas"]["UpdateRoleResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

export async function update(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["UpdateRoleRequestBody"]
  >,
  res: Response<ResponseBody>,
) {
  const role = req.body;

  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;
  const checkPermission = permissions.includes("role:update");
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
      message: error.api.roles.cannotUpdateSystemRole,
      code: "CANNOT_UPDATE_SYSTEM_ROLE",
    });
    return;
  }

  const body = v.safeParse(updateRoleEERequestBodySchema, req.body);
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

  const roleIdService = new RoleIdService(role.id);

  let updatedRole: components["schemas"]["RoleItem"] | null;
  try {
    updatedRole = await roleIdService.updateRole({
      name: body.output.name,
      description: body.output.description,
    });
  } catch (err) {
    logger.error({
      message: "failed to update role in DB",
      err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
    return;
  }

  if (!updatedRole) {
    res.status(404).send({
      message: error.api.roles.roleNotFound,
      code: "ROLE_NOT_FOUND",
    });
    return;
  }

  try {
    await roleIdService.updatePermission(
      (body.output.permissions || []) as Array<
        components["schemas"]["Permission"]
      >,
    );
    const updatedPermissions = await roleIdService.getRolePermissions();

    res.status(200).send({
      role: updatedRole,
      permissions: updatedPermissions?.permissions || [],
    });
  } catch (err) {
    logger.error({
      message: "failed to update role permissions in DB",
      err,
    });

    if (err instanceof ValidationError) {
      res.status(400).send({
        message: err.message,
        code: err.code,
      });
      return;
    }

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}
