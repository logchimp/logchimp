import { describe, it, expect, vi, afterEach } from "vitest";
import { faker } from "@faker-js/faker";
import type { Knex } from "knex";

import database from "../../../../src/database";
import * as roles from "../../../../src/repository/roles";
import * as helpers from "../../../../src/helpers";
import { AuthService } from "../../../../src/services/auth/auth.service";

vi.mock("../../../../src/repository/roles", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../src/repository/roles")>();
  return {
    ...actual,
    assignEveryoneRoleQuery: vi.fn(actual.assignEveryoneRoleQuery),
  };
});

vi.mock("../../../../src/helpers", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../src/helpers")>();
  return {
    ...actual,
    generateUniqueUsername: vi.fn(actual.generateUniqueUsername),
  };
});

const authService = new AuthService();

async function findUserByEmail(email: string) {
  return database("users")
    .select<{ userId: string }>("userId")
    .where({ email: email.toLowerCase() })
    .first();
}

async function getUserRoleNames(userId: string) {
  const rows = await database("roles_users")
    .join("roles", "roles.id", "roles_users.role_id")
    .select<Array<{ name: string }>>("roles.name")
    .where({ "roles_users.user_id": userId });
  return rows.map((row) => row.name);
}

describe("AuthService.CreateUser", () => {
  afterEach(() => {
    vi.mocked(roles.assignEveryoneRoleQuery).mockClear();
    vi.mocked(helpers.generateUniqueUsername).mockClear();
  });

  it("commits the user and the '@everyone' role together", async () => {
    const email = faker.internet.email();

    const user = await authService.CreateUser(email, {
      user: { password: "password" },
    });

    expect(user.email).toBe(email.toLowerCase());
    expect(await getUserRoleNames(user.userId)).toEqual(["@everyone"]);
  });

  it("rolls back the user when the role assignment fails", async () => {
    const email = faker.internet.email();
    vi.mocked(roles.assignEveryoneRoleQuery).mockRejectedValueOnce(
      new Error("role assignment failed"),
    );

    await expect(
      authService.CreateUser(email, { user: { password: "password" } }),
    ).rejects.toThrow("role assignment failed");
    expect(await findUserByEmail(email)).toBeUndefined();

    // the same email can sign up again, since nothing was committed
    const user = await authService.CreateUser(email, {
      user: { password: "password" },
    });
    expect(await getUserRoleNames(user.userId)).toEqual(["@everyone"]);
  });

  it("fails with a clear error and keeps no user when '@everyone' is missing", async () => {
    const email = faker.internet.email();
    const actual = await vi.importActual<
      typeof import("../../../../src/repository/roles")
    >("../../../../src/repository/roles");

    // hide the role inside the same transaction, so the rollback restores it
    vi.mocked(roles.assignEveryoneRoleQuery).mockImplementationOnce(
      async (trx: Knex.Transaction, userId: string) => {
        await trx("roles")
          .where({ name: "@everyone", is_system: 1 })
          .update({ name: "@hidden" });
        return actual.assignEveryoneRoleQuery(trx, userId);
      },
    );

    await expect(
      authService.CreateUser(email, { user: { password: "password" } }),
    ).rejects.toBeInstanceOf(roles.EveryoneRoleNotFoundError);
    expect(await findUserByEmail(email)).toBeUndefined();

    const everyone = await database("roles")
      .where({ name: "@everyone", is_system: 1 })
      .first();
    expect(everyone).toBeDefined();
  });

  it("retries a username collision inside the transaction", async () => {
    const existing = await authService.CreateUser(faker.internet.email(), {
      user: { password: "password" },
    });
    vi.mocked(helpers.generateUniqueUsername).mockReturnValueOnce(
      existing.username,
    );

    const email = faker.internet.email();
    const user = await authService.CreateUser(email, {
      user: { password: "password" },
    });

    expect(user.username).not.toBe(existing.username);
    expect(await getUserRoleNames(user.userId)).toEqual(["@everyone"]);
  });
});
