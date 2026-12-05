import type { Knex } from "knex";
import logger from "../../utils/logger";

export async function up(knex: Knex): Promise<void> {
  try {
    await knex.schema.table("posts", (table) => {
      table.string("source");
    });

    logger.info({
      code: "DATABASE_MIGRATIONS",
      message: "Column added: source in posts",
    });
  } catch (err) {
    logger.error({
      code: "DATABASE_MIGRATIONS",
      message: "Error adding column source in posts",
      err,
    });
    throw err;
  }
}

export async function down(knex: Knex): Promise<void> {
  try {
    const exists = await knex.schema.hasColumn("posts", "source");

    if (exists) {
      await knex.schema.table("posts", (table) => {
        table.dropColumn("source");
      });
    }

    logger.info({
      code: "DATABASE_MIGRATIONS",
      message: "Column dropped: source in posts",
    });
  } catch (err) {
    logger.error({
      code: "DATABASE_MIGRATIONS",
      message: "Error dropping column source in posts",
      err,
    });
    throw err;
  }
}
