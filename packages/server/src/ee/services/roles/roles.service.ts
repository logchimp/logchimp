import type { components } from "@logchimp/api-ts-types";
import { v4 as uuidv4 } from "uuid";

import database from "../../../database";
import { rawPermissionArrayQuery } from "../../../middlewares/auth/helpers";
import { PermissionService } from "./permission.service";
import logger from "../../../utils/logger";
import { ValidationError } from "../../../utils/error";
import { dateToISOString } from "../../../helpers";
import error from "../../../errorResponse.json";
import type { CreateRoleArgs } from "../../controllers/v1/roles/schema";

export interface CreateRoleWithPermissionsArgs {
  id?: string;
  name: string;
  description?: string | null;
}

interface IRolePermissionsTableColumns {
  id: string;
  permission_id: string;
  role_id: string;
}

export class RolesService {
  private permissionService: PermissionService;

  constructor() {
    this.permissionService = new PermissionService();
  }

  async create(args: components["schemas"]["CreateRoleRequestBody"] = {}) {
    const roleId = uuidv4();

    await this.createRoleWithPermissions(
      {
        id: roleId,
        name: args.name ?? "new role",
        description: args.description ?? null,
      },
      args.permissions ?? [],
    );

    return new RoleIdService(roleId).getRole();
  }

  async createRoleWithPermissions(
    role: CreateRoleWithPermissionsArgs,
    permissions: string[],
    options?: {
      isSystem?: number;
      enableLogging?: boolean;
    },
  ) {
    await this.permissionService.load();

    const roleId = role?.id ?? uuidv4();

    const rows: IRolePermissionsTableColumns[] = [];
    const permissionIds = new Set<string>();
    for (const permission of permissions) {
      const permissionStr = (permission || "").trim();
      if (!permissionStr) continue;

      const permissionId =
        this.permissionService.permissionRefs.get(permissionStr);
      if (!permissionId) {
        throw new ValidationError(
          `Unknown permission: ${permissionStr}`,
          "INVALID_PERMISSION",
        );
      }

      if (permissionIds.has(permissionId)) continue;
      permissionIds.add(permissionId);

      rows.push({
        id: uuidv4(),
        permission_id: permissionId,
        role_id: roleId,
      });
    }

    await database.transaction(async (trx) => {
      await trx("roles").insert({
        id: roleId,
        name: role.name,
        description: role.description,
        is_system: options?.isSystem ?? 0,
      });

      if (rows.length === 0) {
        return;
      }
      await trx("permissions_roles").insert(rows);
    });

    if (options && options?.enableLogging) {
      logger.info(
        `Role created: ${role.name} with permissions: ${permissions.join(", ")}`,
      );
    }
  }
}

export class RoleIdService {
  private readonly roleId: string;
  private permissionService: PermissionService;

  constructor(roleId: string) {
    this.roleId = roleId;
    this.permissionService = new PermissionService();
  }

  get getRoleId() {
    return this.roleId;
  }

  async getRole(): Promise<components["schemas"]["RoleItem"] | null> {
    const role = await database
      .select(
        "id",
        "name",
        "description",
        "is_system",
        "created_at",
        "updated_at",
      )
      .from("roles")
      .where({
        id: this.roleId,
      })
      .first();

    if (!role) return null;
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: !!role.is_system,
      created_at: dateToISOString(role.created_at),
      updated_at: dateToISOString(role.updated_at),
    };
  }

  async updateRole(
    _role: Omit<
      components["schemas"]["UpdateRoleRequestBody"],
      "id" | "permissions"
    >,
  ): Promise<components["schemas"]["RoleItem"] | null> {
    const res = await database
      .update({
        name: _role.name,
        description: _role.description,
        updated_at: new Date().toJSON(),
      })
      .from("roles")
      .where({
        id: this.roleId,
      })
      .returning([
        "id",
        "name",
        "description",
        "is_system",
        "created_at",
        "updated_at",
      ]);

    if (!res.length) return null;
    const role = res[0];
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: !!role.is_system,
      created_at: dateToISOString(role.created_at),
      updated_at: dateToISOString(role.updated_at),
    };
  }

  /**
   * Update permissions for a role
   * @param permissions
   */
  async updatePermission(
    permissions: Array<components["schemas"]["Permission"]>,
  ) {
    await this.permissionService.load();

    await database.transaction(async (trx) => {
      // delete all existing permissions for a role
      await trx.delete().from("permissions_roles").where({
        role_id: this.roleId,
      });

      if (permissions.length === 0) {
        return;
      }

      const rows: IRolePermissionsTableColumns[] = [];
      const permissionIds = new Set<string>();
      for (const permission of permissions) {
        const permissionStr = (permission || "").trim();
        if (!permissionStr) continue;

        const permissionId =
          this.permissionService.permissionRefs.get(permissionStr);
        if (!permissionId) {
          throw new ValidationError(
            `Unknown permission: ${permissionStr}`,
            "INVALID_PERMISSION",
          );
        }

        if (permissionIds.has(permissionId)) continue;
        permissionIds.add(permissionId);

        rows.push({
          id: uuidv4(),
          permission_id: permissionId,
          role_id: this.roleId,
        });
      }

      if (rows.length === 0) {
        return;
      }
      await trx("permissions_roles").insert(rows);
    });
  }

  async getRolePermissions() {
    return database
      .select<{
        permissions: Array<components["schemas"]["Permission"]> | null;
      }>(rawPermissionArrayQuery)
      .from("permissions_roles AS pr")
      .leftJoin("permissions AS p", "pr.permission_id", "p.id")
      .where({
        "pr.role_id": this.roleId,
      })
      .first();
  }

  /**
   * Delete a role along with its permission and user assignments
   * in a single transaction.
   *
   * This does not delete system roles.
   */
  async deleteRole() {
    await database.transaction(async (trx) => {
      const role = await trx("roles")
        .select("is_system")
        .where({ id: this.roleId })
        .forUpdate()
        .first();

      if (!role) return;
      if (role.is_system) {
        throw new ValidationError(
          error.api.roles.cannotDeleteSystemRole,
          "CANNOT_DELETE_SYSTEM_ROLE",
        );
      }

      await trx.delete().from("permissions_roles").where({
        role_id: this.roleId,
      });

      await trx.delete().from("roles_users").where({
        role_id: this.roleId,
      });

      await trx.delete().from("roles").where({
        id: this.roleId,
      });
    });
  }
}
