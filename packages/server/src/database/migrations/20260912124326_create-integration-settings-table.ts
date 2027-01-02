import type { Knex } from "knex";
import logger from "../../utils/logger";

export async function up(knex: Knex): Promise<void> {
  try {
    await knex.schema.createTable("integration_settings", (table) => {
      table.string("id").primary();
      table.string("provider", 50).notNullable();
      table.boolean("enabled").notNullable().defaultTo(false);
      table.jsonb("config").notNullable().defaultTo("{}");
      table.timestamp("created_at").defaultTo(knex.fn.now()).notNullable();
      table.timestamp("updated_at").defaultTo(knex.fn.now()).notNullable();

      table.unique(["provider"], {
        indexName: "integration_settings_provider_unique",
      });
    });

    logger.info({
      code: "DATABASE_MIGRATIONS",
      message: "Created 'integration_settings' table",
    });
  } catch (err) {
    logger.error({
      code: "DATABASE_MIGRATIONS",
      message: "Failed to create 'integration_settings' table",
      err,
    });
    throw err;
  }
}

export async function down(knex: Knex): Promise<void> {
  try {
    await knex.schema.dropTable("integration_settings");

    logger.info({
      code: "DATABASE_MIGRATIONS",
      message: "Dropped 'integration_settings' table",
    });
  } catch (err) {
    logger.error({
      code: "DATABASE_MIGRATIONS",
      message: "Failed to drop 'integration_settings' table",
      err,
    });
    throw err;
  }
}
