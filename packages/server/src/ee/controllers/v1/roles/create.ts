import type { Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";
import * as v from "valibot";

// utils
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";
import { ValidationError } from "../../../../utils/error";
import {
  RoleIdService,
  RolesService,
} from "../../../services/roles/roles.service";
import {
  type CreateRoleArgs,
  createRoleEERequestBodySchema,
  schemaBodyErrorMap,
} from "./schema";

type CreateRoleResponseBody =
  components["schemas"]["CreateRoleResponseBody"] & {
    permissions: Array<components["schemas"]["Permission"]>;
  };

type ResponseBody =
  | CreateRoleResponseBody
  | components["schemas"]["GenericAPIErrorResponseBody"];

export async function create(
  req: Request<unknown, unknown, CreateRoleArgs>,
  res: Response<ResponseBody>,
) {
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;
  const checkPermission = permissions.includes("role:create");
  if (!checkPermission) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  const body = v.safeParse(createRoleEERequestBodySchema, req.body ?? {});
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

  const rolesService = new RolesService();

  try {
    const role = await rolesService.create(body.output);
    if (!role) {
      throw new Error("failed to create role in DB");
    }

    const roleIdService = new RoleIdService(role.id);
    const rolePermissions = await roleIdService.getRolePermissions();

    res.status(201).send({
      role,
      permissions: rolePermissions?.permissions || [],
    });
  } catch (err) {
    logger.error({
      message: "failed to create role in DB",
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
