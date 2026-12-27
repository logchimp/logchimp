import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { v4 as uuid } from "uuid";
import { faker } from "@faker-js/faker";
import type { components } from "@logchimp/api-ts-types";

import app from "../../utils/app";
import database from "../../../../src/database";
import { createUser } from "../../../utils/seed/user";
import { role as generateRole } from "../../../utils/generators";
import { createRoleWithPermissions } from "../../../utils/createRoleWithPermissions";
import { toSlug } from "../../../../src/helpers";
import { GET_ROLES_FILTER_COUNT } from "../../../../src/ee/constants";
import { licenseService } from "../../../../src/ee/do-not-remove/services/LicenseService";
import { ENTERPRISE_LICENSE } from "../../utils";

const roleIdSlug = toSlug(faker.commerce.productName());
const userIdSlug = toSlug(faker.commerce.productName());

// Get all roles
describe("GET /api/v1/roles", () => {
  let authUser: components["schemas"]["AuthUser"];
  beforeAll(async () => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
    await database.transaction(async (trx) => {
      // Seed 30 roles
      for (let i = 0; i < 30; i++) {
        await trx("roles").insert({
          id: uuid(),
          name: faker.commerce.productName().substring(0, 30),
          description: faker.commerce.productDescription().substring(0, 50),
        });
      }
    });

    const { user } = await createUser();
    authUser = user;
    await createRoleWithPermissions(user.userId, ["role:read"], {
      roleName: "Spectator",
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).get("/api/v1/roles");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it.skip("should get 0 roles", async () => {
    const response = await supertest(app).get("/api/v1/roles");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.results).toHaveLength(0);
    expect(response.body.roles).toHaveLength(0);
  });

  it("should not have permission 'role:read'", async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  describe("'?first=' param", () => {
    it("should return default list when no '?first=' param", async () => {
      const res = await supertest(app)
        .get("/api/v1/roles")
        .set("Authorization", `Bearer ${authUser.authToken}`);

      const firstItem: components["schemas"]["RoleItem"] = res.body.results[0];
      const lastItem: components["schemas"]["RoleItem"] =
        res.body.results[res.body.results.length - 1];

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);

      expect(res.body.results).toHaveLength(GET_ROLES_FILTER_COUNT);
      expect(res.body.roles).toHaveLength(GET_ROLES_FILTER_COUNT);
      expect(Array.isArray(res.body.results)).toBeTruthy();
      expect(Array.isArray(res.body.roles)).toBeTruthy();

      expect(res.body.page_info).toBeDefined();
      expect(typeof res.body.page_info.count).toBe("number");
      expect(typeof res.body.page_info.current_page).toBe("number");
      expect(typeof res.body.page_info.has_next_page).toBe("boolean");

      expect(res.body.page_info.start_cursor).toBe(firstItem.id);
      expect(res.body.page_info.end_cursor).toBe(lastItem.id);
      expect(res.body.page_info.start_cursor).toBeTypeOf("string");
      expect(res.body.page_info.end_cursor).toBeTypeOf("string");
      expect(res.body.page_info.has_next_page).toBe(true);

      // expect(res.body.total_count).toBe(15);
    });

    it("should return 5 items per page with '?first=5'", async () => {
      const res = await supertest(app)
        .get("/api/v1/roles")
        .query({ first: 5 })
        .set("Authorization", `Bearer ${authUser.authToken}`);

      const firstItem: components["schemas"]["RoleItem"] = res.body.results[0];
      const lastItem: components["schemas"]["RoleItem"] =
        res.body.results[res.body.results.length - 1];

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);

      expect(res.body.results).toHaveLength(5);
      expect(res.body.roles).toHaveLength(5);
      expect(Array.isArray(res.body.results)).toBeTruthy();
      expect(Array.isArray(res.body.roles)).toBeTruthy();

      expect(res.body.page_info.start_cursor).toBe(firstItem.id);
      expect(res.body.page_info.end_cursor).toBe(lastItem.id);
      expect(res.body.page_info.start_cursor).toBeTypeOf("string");
      expect(res.body.page_info.end_cursor).toBeTypeOf("string");
      expect(res.body.page_info.has_next_page).toBe(true);
      expect(res.body.page_info.end_cursor).not.toBe(
        res.body.page_info.start_cursor,
      );
      expect(res.body.page_info.count).toBe(5);

      // expect(res.body.total_pages).toBe(2); // 10 public / 5 per page
      // expect(res.body.total_count).toBe(10);
    });

    it("should cap the '?first=' param value with 10 max items", async () => {
      const res = await supertest(app)
        .get("/api/v1/roles")
        .query({ first: 25 })
        .set("Authorization", `Bearer ${authUser.authToken}`);

      const firstItem: components["schemas"]["RoleItem"] = res.body.results[0];
      const lastItem: components["schemas"]["RoleItem"] =
        res.body.results[res.body.results.length - 1];

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);

      expect(res.body.results).toHaveLength(GET_ROLES_FILTER_COUNT);
      expect(res.body.roles).toHaveLength(GET_ROLES_FILTER_COUNT);
      expect(Array.isArray(res.body.results)).toBeTruthy();
      expect(Array.isArray(res.body.roles)).toBeTruthy();

      expect(res.body.page_info.start_cursor).toBe(firstItem.id);
      expect(res.body.page_info.end_cursor).toBe(lastItem.id);
      expect(res.body.page_info.start_cursor).toBeTypeOf("string");
      expect(res.body.page_info.end_cursor).toBeTypeOf("string");
      expect(res.body.page_info.has_next_page).toBe(true);
      expect(res.body.page_info.end_cursor).not.toBe(
        res.body.page_info.start_cursor,
      );
    });

    it("should throw 'VALIDATION_ERROR' error on '?first=0'", async () => {
      const response = await supertest(app)
        .get("/api/v1/roles")
        .query({ first: 0 })
        .set("Authorization", `Bearer ${authUser.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(400);

      expect(response.body.code).toBe("VALIDATION_ERROR");
      expect(response.body.message).toBe("Invalid query parameters");
      expect(response.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            message: "Too small: expected number to be >=1",
          }),
        ]),
      );
    });
  });

  describe("'?after=' param", () => {
    it("should handle cursor pagination correctly", async () => {
      const res1 = await supertest(app)
        .get("/api/v1/roles")
        .query({ first: 3 })
        .set("Authorization", `Bearer ${authUser.authToken}`);
      expect(res1.headers["content-type"]).toContain("application/json");
      const lastId = res1.body.results[2].id;
      expect(res1.body.page_info.start_cursor).toBe(res1.body.results[0].id);
      expect(res1.body.page_info.end_cursor).toBe(lastId);

      const res2 = await supertest(app)
        .get("/api/v1/roles")
        .query({
          first: 3,
          after: lastId,
        })
        .set("Authorization", `Bearer ${authUser.authToken}`);
      expect(res2.headers["content-type"]).toContain("application/json");
      expect(res2.status).toBe(200);
      expect(res2.body.results).toHaveLength(3);
      expect(res2.body.page_info.start_cursor).toBeTypeOf("string");
      expect(res2.body.page_info.end_cursor).toBeTypeOf("string");
      expect(res2.body.page_info.start_cursor).toBe(res2.body.results[0].id);
      expect(res2.body.page_info.end_cursor).toBe(res2.body.results[2].id);

      const ids1 = res1.body.results.map(
        (r: components["schemas"]["RoleItem"]) => r.id,
      );
      const ids2 = res2.body.results.map(
        (r: components["schemas"]["RoleItem"]) => r.id,
      );
      expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);
    });

    it("should throw 'VALIDATION_ERROR' error for invalid '?after=' param", async () => {
      const res = await supertest(app)
        .get("/api/v1/roles")
        .query({
          first: 3,
          after: "invalid-uuid",
        })
        .set("Authorization", `Bearer ${authUser.authToken}`);

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
      expect(res.body.errors).toBeDefined();
    });

    it("should handle empty '?after=' param gracefully", async () => {
      const res = await supertest(app)
        .get("/api/v1/roles")
        .query({
          first: 3,
          after: "",
        })
        .set("Authorization", `Bearer ${authUser.authToken}`);

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(400);

      expect(res.body.code).toBe("VALIDATION_ERROR");
      expect(res.body.message).toBe("Invalid query parameters");
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            message: "Invalid cursor value",
          }),
        ]),
      );
    });
  });
});

describe("POST /api/v1/roles", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).post("/api/v1/roles");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should not have permission 'role:create'", async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should create a role with default values", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:create"], {
      roleName: "Role creator",
    });
    const response = await supertest(app)
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);

    const role = response.body.role;
    expect(role.name).toBe("new role");
    expect(role.description).toBeNull();
  });

  it("should create a role with name, description and permissions", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:create"], {
      roleName: "Role creator",
    });

    const response = await supertest(app)
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        name: "  Support agents  ",
        description: "  Handles support requests  ",
        permissions: ["post:read", "post:create"],
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);

    const role = response.body.role;
    expect(role.id).toBeDefined();
    expect(role.name).toBe("Support agents");
    expect(role.description).toBe("Handles support requests");
    expect([...response.body.permissions].sort()).toEqual([
      "post:create",
      "post:read",
    ]);

    const createdRole = await database("roles").where({ id: role.id }).first();
    expect(createdRole).toBeDefined();
    expect(createdRole.name).toBe("Support agents");
    expect(createdRole.description).toBe("Handles support requests");

    const createdPermissions = await database("permissions_roles").where({
      role_id: role.id,
    });
    expect(createdPermissions).toHaveLength(2);
  });

  it("should deduplicate repeated permissions when creating a role", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:create"], {
      roleName: "Role creator",
    });

    const response = await supertest(app)
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        name: "Duplicate permissions role",
        permissions: ["post:read", "post:read"],
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);

    const role = response.body.role;
    expect(response.body.permissions).toEqual(["post:read"]);

    const createdPermissions = await database("permissions_roles").where({
      role_id: role.id,
    });
    expect(createdPermissions).toHaveLength(1);
  });

  describe("Validation Errors", () => {
    const validationErrorCases = [
      {
        name: "empty role name",
        fields: { name: "" },
        errors: [
          {
            field: "name",
            code: "ROLE_NAME_MISSING",
            message: "Role name missing",
          },
        ],
      },
      {
        name: "non-string role name",
        fields: { name: 1 },
        errors: [
          {
            field: "name",
            code: "ROLE_NAME_MISSING",
            message: "Role name missing",
          },
        ],
      },
      {
        name: "overlong role name",
        fields: { name: "a".repeat(31) },
        errors: [
          {
            field: "name",
            code: "NAME_TOO_LONG",
            message: "Role name cannot be longer than 30 characters",
          },
        ],
      },
      {
        name: "overlong description",
        fields: { name: "Support", description: "a".repeat(51) },
        errors: [
          {
            field: "description",
            code: "DESCRIPTION_TOO_LONG",
            message: "Role description cannot be longer than 50 characters",
          },
        ],
      },
      {
        name: "non-string description",
        fields: { name: "Support", description: 1 },
        errors: [
          {
            field: "description",
            code: "STRING_EXPECTED",
            message: "String value expected",
          },
        ],
      },
      {
        name: "non-array permissions",
        fields: { name: "Support", permissions: "role:read" },
        errors: [
          {
            field: "permissions",
            code: "ARRAY_EXPECTED",
            message: "Array value expected",
          },
        ],
      },
      {
        name: "non-string permission item",
        fields: { name: "Support", permissions: ["role:read", 1] },
        errors: [
          {
            field: "permissions.1",
            code: "STRING_EXPECTED",
            message: "String value expected",
          },
        ],
      },
      {
        name: "multiple invalid fields",
        fields: { name: "a".repeat(31), description: 1 },
        errors: [
          {
            field: "name",
            code: "NAME_TOO_LONG",
            message: "Role name cannot be longer than 30 characters",
          },
          {
            field: "description",
            code: "STRING_EXPECTED",
            message: "String value expected",
          },
        ],
      },
    ];

    it.each(validationErrorCases)("$name", async ({ fields, errors }) => {
      const { user } = await createUser();
      await createRoleWithPermissions(user.userId, ["role:create"], {
        roleName: "Role creator",
      });

      const response = await supertest(app)
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${user.authToken}`)
        .send(fields);

      expect(response.status).toBe(400);
      expect(response.body.code).toBe("VALIDATION_ERROR");
      expect(response.body.message).toBe("Invalid body parameters");
      expect(response.body.errors).toEqual(errors);
      for (const error of response.body.errors) {
        expect(Object.keys(error).sort()).toEqual(["code", "field", "message"]);
        expect(error.code).not.toBe("VALIDATION_ERROR");
        expect(error.code).not.toBe(error.message);
      }
    });

    it("does not create a role when validation fails", async () => {
      const { user } = await createUser();
      await createRoleWithPermissions(user.userId, ["role:create"], {
        roleName: "Role creator",
      });

      const response = await supertest(app)
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${user.authToken}`)
        .send({
          name: "SupportValidationProbe",
          description: 1,
          permissions: ["post:read"],
        });

      expect(response.status).toBe(400);
      expect(response.body.code).toBe("VALIDATION_ERROR");

      const role = await database("roles")
        .where({ name: "SupportValidationProbe" })
        .first();
      expect(role).toBeUndefined();
    });

    it("returns INVALID_PERMISSION for an unknown permission string", async () => {
      const { user } = await createUser();
      await createRoleWithPermissions(user.userId, ["role:create"], {
        roleName: "Role creator",
      });

      const response = await supertest(app)
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${user.authToken}`)
        .send({
          name: "SupportUnknownPermissionProbe",
          permissions: ["unknown:permission"],
        });

      expect(response.status).toBe(400);
      expect(response.body.code).toBe("INVALID_PERMISSION");
      expect(response.body.message).toBe(
        "Unknown permission: unknown:permission",
      );

      const role = await database("roles")
        .where({ name: "SupportUnknownPermissionProbe" })
        .first();
      expect(role).toBeUndefined();
    });
  });
});

describe("PATCH /api/v1/roles", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).patch("/api/v1/roles");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should not have permission 'role:update'", async () => {
    const { user } = await createUser();
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .patch("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        id: generatedRole.id,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should not update a system role before validating the request body", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:update"], {
      roleName: "Role updater",
    });
    const systemRole = await database("roles")
      .where({ name: "@everyone", is_system: 1 })
      .first();

    expect(systemRole).toBeDefined();

    const response = await supertest(app)
      .patch("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({ id: systemRole.id });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CANNOT_UPDATE_SYSTEM_ROLE");
  });

  it('should throw error "ROLE_NOT_FOUND"', async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .patch("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        id: uuid(),
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("ROLE_NOT_FOUND");
  });

  it("should update role", async () => {
    const { user } = await createUser();
    const role = await createRoleWithPermissions(user.userId, ["role:update"], {
      roleName: "Role update",
    });

    const name = "role updated!!!!";
    const description = faker.commerce.productDescription().substring(0, 50);
    const response = await supertest(app)
      .patch("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        id: role,
        name,
        description,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const resRole = response.body.role;
    expect(resRole.name).toBe(name);
    expect(resRole.description).toBe(description);

    expect(response.body.permissions).toStrictEqual([]);
    expect(response.body.permissions).toHaveLength(0);
  });

  it("should deduplicate repeated permissions when updating a role", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:update"], {
      roleName: "Role updater",
    });
    const targetRoleId = await createRoleWithPermissions("", ["role:read"], {
      roleName: "Target role",
    });

    const response = await supertest(app)
      .patch("/api/v1/roles")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        id: targetRoleId,
        name: "Target role",
        permissions: ["post:read", "post:read"],
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    expect(response.body.permissions).toEqual(["post:read"]);

    const updatedPermissions = await database("permissions_roles").where({
      role_id: targetRoleId,
    });
    expect(updatedPermissions).toHaveLength(1);
  });

  describe("Validation Errors", () => {
    const validationErrorCases = [
      {
        name: "missing role name",
        fields: {},
        errors: [
          {
            field: "name",
            code: "ROLE_NAME_MISSING",
            message: "Role name missing",
          },
        ],
      },
      {
        name: "overlong role name",
        fields: { name: "a".repeat(31) },
        errors: [
          {
            field: "name",
            code: "NAME_TOO_LONG",
            message: "Role name cannot be longer than 30 characters",
          },
        ],
      },
      {
        name: "overlong description",
        fields: { name: "Support", description: "a".repeat(51) },
        errors: [
          {
            field: "description",
            code: "DESCRIPTION_TOO_LONG",
            message: "Role description cannot be longer than 50 characters",
          },
        ],
      },
      {
        name: "non-string description",
        fields: { name: "Support", description: 1 },
        errors: [
          {
            field: "description",
            code: "STRING_EXPECTED",
            message: "String value expected",
          },
        ],
      },
      {
        name: "non-array permissions",
        fields: { name: "Support", permissions: "role:read" },
        errors: [
          {
            field: "permissions",
            code: "ARRAY_EXPECTED",
            message: "Array value expected",
          },
        ],
      },
      {
        name: "non-string permission item",
        fields: { name: "Support", permissions: ["role:read", 1] },
        errors: [
          {
            field: "permissions.1",
            code: "STRING_EXPECTED",
            message: "String value expected",
          },
        ],
      },
      {
        name: "multiple invalid fields",
        fields: { name: "a".repeat(31), description: 1 },
        errors: [
          {
            field: "name",
            code: "NAME_TOO_LONG",
            message: "Role name cannot be longer than 30 characters",
          },
          {
            field: "description",
            code: "STRING_EXPECTED",
            message: "String value expected",
          },
        ],
      },
    ];

    it.each(validationErrorCases)("$name", async ({ fields, errors }) => {
      const { user } = await createUser();
      const roleId = await createRoleWithPermissions(
        user.userId,
        ["role:update"],
        { roleName: "Role updater" },
      );

      const response = await supertest(app)
        .patch("/api/v1/roles")
        .set("Authorization", `Bearer ${user.authToken}`)
        .send({ id: roleId, ...fields });

      expect(response.status).toBe(400);
      expect(response.body.code).toBe("VALIDATION_ERROR");
      expect(response.body.message).toBe("Invalid body parameters");
      expect(response.body.errors).toEqual(errors);
      for (const error of response.body.errors) {
        expect(Object.keys(error).sort()).toEqual(["code", "field", "message"]);
        expect(error.code).not.toBe("VALIDATION_ERROR");
        expect(error.code).not.toBe(error.message);
      }
    });

    it("does not change role fields or permissions when validation fails", async () => {
      const { user } = await createUser();
      await createRoleWithPermissions(user.userId, ["role:update"], {
        roleName: "Role updater",
      });
      const targetRoleId = await createRoleWithPermissions(
        "",
        ["role:create"],
        { roleName: "Target role" },
      );
      const roleBefore = await database("roles")
        .select("name", "description")
        .where({ id: targetRoleId })
        .first();
      const permissionsBefore = await database("permissions_roles")
        .select("permission_id")
        .where({ role_id: targetRoleId })
        .orderBy("permission_id");

      const response = await supertest(app)
        .patch("/api/v1/roles")
        .set("Authorization", `Bearer ${user.authToken}`)
        .send({
          id: targetRoleId,
          name: "a".repeat(31),
          description: 1,
          permissions: ["role:read"],
        });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        {
          field: "name",
          code: "NAME_TOO_LONG",
          message: "Role name cannot be longer than 30 characters",
        },
        {
          field: "description",
          code: "STRING_EXPECTED",
          message: "String value expected",
        },
      ]);

      const roleAfter = await database("roles")
        .select("name", "description")
        .where({ id: targetRoleId })
        .first();
      const permissionsAfter = await database("permissions_roles")
        .select("permission_id")
        .where({ role_id: targetRoleId })
        .orderBy("permission_id");

      expect(roleAfter).toEqual(roleBefore);
      expect(permissionsAfter).toEqual(permissionsBefore);
    });

    it("returns INVALID_PERMISSION for an unknown permission string", async () => {
      const { user } = await createUser();
      await createRoleWithPermissions(user.userId, ["role:update"], {
        roleName: "Role updater",
      });
      const targetRoleId = await createRoleWithPermissions("", ["role:read"], {
        roleName: "Target role",
      });
      const targetRole = await database("roles")
        .where({ id: targetRoleId })
        .first();

      const response = await supertest(app)
        .patch("/api/v1/roles")
        .set("Authorization", `Bearer ${user.authToken}`)
        .send({
          id: targetRoleId,
          name: targetRole.name,
          description: targetRole.description,
          permissions: ["unknown:permission"],
        });

      expect(response.status).toBe(400);
      expect(response.body.code).toBe("INVALID_PERMISSION");
      expect(response.body.message).toBe(
        "Unknown permission: unknown:permission",
      );
    });
  });
});

describe("DELETE /api/v1/roles/:role_id", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).delete(`/api/v1/roles/${uuid()}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT' when auth header is malformed", async () => {
    const { user: authUser } = await createUser({ isVerified: true });

    const response = await supertest(app)
      .delete(`/api/v1/roles/${uuid()}`)
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  [
    undefined,
    null,
    57241,
    roleIdSlug,

    // VBScript and Other Protocols
    `vbscript:msgbox("XSS")`,
    `livescript:alert('XSS')`,
    `mocha:alert('XSS')`,
    `charset:alert('XSS')`,

    "%20", // Just whitespace
  ].map((value) =>
    it(`should throw error "INVALID_ROLE_ID" for role_id value "${value}"`, async () => {
      const { user } = await createUser();

      const response = await supertest(app)
        .delete(`/api/v1/roles/${value}`)
        .set("Authorization", `Bearer ${user.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("INVALID_ROLE_ID");
    }),
  );

  it('should throw error "ROLE_NOT_FOUND"', async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .delete(`/api/v1/roles/${uuid()}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("ROLE_NOT_FOUND");
  });

  it(`should throw error "DECODE_URI_ERROR" with :role_id as "*&^(*&$%&*^&%&^%*"`, async () => {
    const response = await supertest(app).delete(
      `/api/v1/roles/*&^(*&$%&*^&%&^%*`,
    );

    expect(response.headers["content-type"]).toContain("application/json");

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("DECODE_URI_ERROR");
  });

  it("should not have 'role:destroy' permission", async () => {
    const { user } = await createUser();
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .delete(`/api/v1/roles/${generatedRole.id}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");

    const role = await database("roles")
      .where({ id: generatedRole.id })
      .first();
    expect(role).toBeDefined();
  });

  it("should not delete a system role", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:destroy"], {
      roleName: "Role destroyer",
    });

    const systemRole = await database("roles")
      .where({ name: "@everyone", is_system: 1 })
      .first();
    expect(systemRole).toBeDefined();

    const response = await supertest(app)
      .delete(`/api/v1/roles/${systemRole.id}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CANNOT_DELETE_SYSTEM_ROLE");

    const role = await database("roles").where({ id: systemRole.id }).first();
    expect(role).toBeDefined();
  });

  it("should not delete a system role when a non-system role id is sent in the request body", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:destroy"], {
      roleName: "Role destroyer",
    });

    const systemRole = await database("roles")
      .where({ name: "@everyone", is_system: 1 })
      .first();
    expect(systemRole).toBeDefined();

    const { user: victim } = await createUser();
    const decoyRoleId = await createRoleWithPermissions(
      victim.userId,
      ["post:read"],
      { roleName: "Decoy role" },
    );

    const response = await supertest(app)
      .delete(`/api/v1/roles/${systemRole.id}`)
      .send({ id: decoyRoleId })
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CANNOT_DELETE_SYSTEM_ROLE");

    const systemRoleAfter = await database("roles")
      .where({ id: systemRole.id })
      .first();
    expect(systemRoleAfter).toBeDefined();

    const decoyRoleAfter = await database("roles")
      .where({ id: decoyRoleId })
      .first();
    expect(decoyRoleAfter).toBeDefined();
  });

  it("should ignore a role id sent in the request body when deleting by URL param", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:destroy"], {
      roleName: "Role destroyer",
    });

    const { user: victim } = await createUser();
    const targetRoleId = await createRoleWithPermissions(
      victim.userId,
      ["post:read"],
      { roleName: "Target role" },
    );
    const otherRoleId = await createRoleWithPermissions(
      victim.userId,
      ["post:read"],
      { roleName: "Other role" },
    );

    const response = await supertest(app)
      .delete(`/api/v1/roles/${targetRoleId}`)
      .send({ id: otherRoleId })
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.status).toBe(204);

    const targetRole = await database("roles")
      .where({ id: targetRoleId })
      .first();
    expect(targetRole).toBeUndefined();

    const otherRole = await database("roles")
      .where({ id: otherRoleId })
      .first();
    expect(otherRole).toBeDefined();
  });

  it("should delete role along with its permissions and assigned users", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:destroy"], {
      roleName: "Role destroyer",
    });

    const { user: victim } = await createUser();
    const targetRoleId = await createRoleWithPermissions(
      victim.userId,
      ["post:read", "post:create"],
      { roleName: "ToDelete" },
    );

    const permissions = await database("permissions_roles").where({
      role_id: targetRoleId,
    });
    expect(permissions).toHaveLength(2);

    const roleUsers = await database("roles_users").where({
      role_id: targetRoleId,
    });
    expect(roleUsers).toHaveLength(1);

    const response = await supertest(app)
      .delete(`/api/v1/roles/${targetRoleId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.status).toBe(204);

    const role = await database("roles").where({ id: targetRoleId }).first();
    expect(role).toBeUndefined();

    const deletedPermissions = await database("permissions_roles").where({
      role_id: targetRoleId,
    });
    expect(deletedPermissions).toHaveLength(0);

    const deletedRoleUsers = await database("roles_users").where({
      role_id: targetRoleId,
    });
    expect(deletedRoleUsers).toHaveLength(0);

    const responseAfterDelete = await supertest(app)
      .delete(`/api/v1/roles/${targetRoleId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(responseAfterDelete.headers["content-type"]).toContain(
      "application/json",
    );
    expect(responseAfterDelete.status).toBe(404);
    expect(responseAfterDelete.body.code).toBe("ROLE_NOT_FOUND");
  });
});

describe("GET /api/v1/roles/:id", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).get(`/api/v1/roles/${uuid()}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT' when auth header is malformed", async () => {
    const { user: authUser } = await createUser({ isVerified: true });

    const response = await supertest(app)
      .get(`/api/v1/roles/${uuid()}`)
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  it(`should throw error "DECODE_URI_ERROR" with :id as "*&^(*&$%&*^&%&^%*"`, async () => {
    const response = await supertest(app).get(
      `/api/v1/roles/*&^(*&$%&*^&%&^%*`,
    );

    expect(response.headers["content-type"]).toContain("application/json");

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("DECODE_URI_ERROR");
  });

  it('should throw error "ROLE_NOT_FOUND"', async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .get(`/api/v1/roles/${uuid()}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("ROLE_NOT_FOUND");
  });

  it("should not have permission 'role:read'", async () => {
    const { user } = await createUser();
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .get(`/api/v1/roles/${generatedRole.id}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should get role by ID and empty permissions list", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:read"], {
      roleName: "Role reader",
    });
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .get(`/api/v1/roles/${generatedRole.id}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");

    const role = response.body.role;
    expect(role.name).toBe(generatedRole.name);
    expect(role.description).toBeNull();

    expect(response.body.role.permissions).toHaveLength(0);
    expect(response.body.role.permissions).toStrictEqual([]);
  });

  it("should get role by ID with permissions", async () => {
    const { user } = await createUser();
    const permissions: Array<components["schemas"]["Permission"]> = [
      "post:read",
      "post:create",
      "post:update",
      "post:destroy",
      "board:read",
      "board:create",
      "board:update",
      "board:destroy",
      "board:assign",
      "board:unassign",
      "vote:create",
      "vote:destroy",
      "vote:assign",
      "vote:unassign",
      "role:read",
    ];
    const roleName = "Custom role";
    const roleId = await createRoleWithPermissions(user.userId, permissions, {
      roleName,
    });

    const response = await supertest(app)
      .get(`/api/v1/roles/${roleId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.role.id).toEqual(roleId);
    expect(response.body.role.name).toEqual(roleName);
    expect(response.body.role.permissions).toEqual(permissions);
  });
});

describe("PUT /api/v1/roles/:role_id/users/:user_id", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).put(
      `/api/v1/roles/${uuid()}/users/${uuid()}`,
    );

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT' when auth header is malformed", async () => {
    const { user: authUser } = await createUser({ isVerified: true });

    const response = await supertest(app)
      .put(`/api/v1/roles/${uuid()}/users/${uuid()}`)
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  [
    undefined,
    null,
    57241,
    roleIdSlug,

    // VBScript and Other Protocols
    `vbscript:msgbox("XSS")`,
    `livescript:alert('XSS')`,
    `mocha:alert('XSS')`,
    `charset:alert('XSS')`,

    "%20", // Just whitespace
  ].map((value) =>
    it(`should throw error "INVALID_ROLE_ID" for role_id value "${value}"`, async () => {
      const { user } = await createUser();

      const response = await supertest(app)
        .put(`/api/v1/roles/${value}/users/${uuid()}`)
        .set("Authorization", `Bearer ${user.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("INVALID_ROLE_ID");
    }),
  );

  it('should throw error "ROLE_NOT_FOUND"', async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .put(`/api/v1/roles/${uuid()}/users/${uuid()}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("ROLE_NOT_FOUND");
  });

  [
    undefined,
    null,
    57241,
    userIdSlug,

    // VBScript and Other Protocols
    `vbscript:msgbox("XSS")`,
    `livescript:alert('XSS')`,
    `mocha:alert('XSS')`,
    `charset:alert('XSS')`,

    "%20", // Just whitespace
  ].map((value) =>
    it(`should throw error "INVALID_USER_ID" for user_id value "${value}"`, async () => {
      const { user } = await createUser();
      const generatedRole = await generateRole();

      const response = await supertest(app)
        .put(`/api/v1/roles/${generatedRole.id}/users/${value}`)
        .set("Authorization", `Bearer ${user.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("INVALID_USER_ID");
    }),
  );

  it('should throw error "USER_NOT_FOUND"', async () => {
    const { user } = await createUser();
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .put(`/api/v1/roles/${generatedRole.id}/users/${uuid()}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("USER_NOT_FOUND");
  });

  it(`should throw error "DECODE_URI_ERROR" with :userId & :roleId as "*&^(*&$%&*^&%&^%*"`, async () => {
    const response = await supertest(app).put(
      `/api/v1/roles/*&^(*&$%&*^&%&^%*/users/*&^(*&$%&*^&%&^%*`,
    );

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("DECODE_URI_ERROR");
  });

  it("should not have 'role:assign' permission", async () => {
    const { user } = await createUser();
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .put(`/api/v1/roles/${generatedRole.id}/users/${user.userId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should assign role to new user", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:assign"], {
      roleName: "Role assigner",
    });
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .put(`/api/v1/roles/${generatedRole.id}/users/${user.userId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    expect(response.body.success).toBe(1);
    expect(response.body.id).toBe(generatedRole.id);
    expect(response.body.name).toBe(generatedRole.name);
  });

  it("should throw error 'ROLE_USER_CONFLICT' on assigning role twice to same user", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:assign"], {
      roleName: "Role assigner",
    });
    const generatedRole = await generateRole();

    await supertest(app)
      .put(`/api/v1/roles/${generatedRole.id}/users/${user.userId}`)
      .set("Authorization", `Bearer ${user.authToken}`);
    const response = await supertest(app)
      .put(`/api/v1/roles/${generatedRole.id}/users/${user.userId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(409);

    expect(response.body.success).toBe(0);
  });
});

describe("DELETE /api/v1/roles/:role_id/users/:user_id", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).delete(
      `/api/v1/roles/${uuid()}/users/${uuid()}`,
    );

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT' when auth header is malformed", async () => {
    const { user: authUser } = await createUser({ isVerified: true });

    const response = await supertest(app)
      .delete(`/api/v1/roles/${uuid()}/users/${uuid()}`)
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  [
    undefined,
    null,
    57241,
    roleIdSlug,

    // VBScript and Other Protocols
    `vbscript:msgbox("XSS")`,
    `livescript:alert('XSS')`,
    `mocha:alert('XSS')`,
    `charset:alert('XSS')`,

    "%20", // Just whitespace
  ].map((value) =>
    it(`should throw error "INVALID_ROLE_ID" for role_id value "${value}"`, async () => {
      const { user } = await createUser();

      const response = await supertest(app)
        .delete(`/api/v1/roles/${value}/users/${uuid()}`)
        .set("Authorization", `Bearer ${user.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("INVALID_ROLE_ID");
    }),
  );

  it('should throw error "ROLE_NOT_FOUND"', async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .delete(`/api/v1/roles/${uuid()}/users/${uuid()}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("ROLE_NOT_FOUND");
  });

  [
    undefined,
    null,
    57241,
    userIdSlug,

    // VBScript and Other Protocols
    `vbscript:msgbox("XSS")`,
    `livescript:alert('XSS')`,
    `mocha:alert('XSS')`,
    `charset:alert('XSS')`,

    "%20", // Just whitespace
  ].map((value) =>
    it(`should throw error "INVALID_USER_ID" for user_id value "${value}"`, async () => {
      const { user } = await createUser();
      const generatedRole = await generateRole();

      const response = await supertest(app)
        .delete(`/api/v1/roles/${generatedRole.id}/users/${value}`)
        .set("Authorization", `Bearer ${user.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("INVALID_USER_ID");
    }),
  );

  it('should throw error "USER_NOT_FOUND"', async () => {
    const { user } = await createUser();
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .delete(`/api/v1/roles/${generatedRole.id}/users/${uuid()}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("USER_NOT_FOUND");
  });

  it(`should throw error "DECODE_URI_ERROR" with :userId & :roleId as "*&^(*&$%&*^&%&^%*"`, async () => {
    const response = await supertest(app).delete(
      `/api/v1/roles/*&^(*&$%&*^&%&^%*/users/*&^(*&$%&*^&%&^%*`,
    );

    expect(response.headers["content-type"]).toContain("application/json");

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("DECODE_URI_ERROR");
  });

  it("should not have 'role:unassign' permission", async () => {
    const { user } = await createUser();
    const generatedRole = await generateRole();

    const response = await supertest(app)
      .put(`/api/v1/roles/${generatedRole.id}/users/${user.userId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should unassign role to new user", async () => {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["role:unassign"], {
      roleName: "Role assigner",
    });
    const generatedRole = await generateRole();

    await supertest(app)
      .put(`/api/v1/roles/${generatedRole.id}/users/${user.userId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    const response = await supertest(app)
      .delete(`/api/v1/roles/${generatedRole.id}/users/${user.userId}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.status).toBe(204);
  });
});
