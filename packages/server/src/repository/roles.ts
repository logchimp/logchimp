import type { Knex } from "knex";
import { v4 as uuidv4 } from "uuid";

export class EveryoneRoleNotFoundError extends Error {
  constructor() {
    super("The system '@everyone' role was not found");
    this.name = "EveryoneRoleNotFoundError";
  }
}

/**
 * Assign the system '@everyone' role to a user
 *
 * Pass the transaction used to create the user, so a failure here
 * rolls back the user as well.
 */
export const assignEveryoneRoleQuery = async (
  trx: Knex.Transaction,
  userId: string,
) => {
  const getRole = await trx
    .select<{ id: string }>("id")
    .from("roles")
    .where({
      name: "@everyone",
      is_system: 1,
    })
    .first();

  if (!getRole) {
    throw new EveryoneRoleNotFoundError();
  }

  await trx
    .insert({
      id: uuidv4(),
      role_id: getRole.id,
      user_id: userId,
    })
    .into("roles_users");
};
