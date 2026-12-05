import type { Knex } from "knex";
import logger from "../../utils/logger";

/**
 * One row per feedback form submitted from Slack. `view_id` (Slack's id of the
 * modal) is the idempotency key: a double submit or a retried job can never
 * create a second post.
 */
export async function up(knex: Knex): Promise<void> {
  try {
    await knex.schema.createTable("slack_submissions", (t) => {
      t.uuid("id").primary();
      t.string("view_id").notNullable();
      t.string("team_id", 100).notNullable();
      t.string("slack_user_id", 100).notNullable();
      t.uuid("user_id")
        .references("userId")
        .inTable("users")
        .onDelete("SET NULL");
      t.uuid("post_id")
        .references("postId")
        .inTable("posts")
        .onDelete("SET NULL");
      t.enu("status", ["processing", "completed", "failed"])
        .notNullable()
        .defaultTo("processing");
      t.text("error");
      t.dateTime("created_at").notNullable().defaultTo(knex.fn.now());
      t.dateTime("updated_at").notNullable().defaultTo(knex.fn.now());

      t.unique(["view_id"], { indexName: "slack_submissions_view_id_unique" });
    });

    logger.info({
      code: "DATABASE_MIGRATIONS",
      message: "Created 'slack_submissions' table",
    });
  } catch (err) {
    logger.error({
      code: "DATABASE_MIGRATIONS",
      message: "Failed to create 'slack_submissions' table",
      err,
    });
    throw err;
  }
}

export async function down(knex: Knex): Promise<void> {
  try {
    await knex.schema.dropTable("slack_submissions");

    logger.info({
      code: "DATABASE_MIGRATIONS",
      message: "Dropped 'slack_submissions' table",
    });
  } catch (err) {
    logger.error({
      code: "DATABASE_MIGRATIONS",
      message: "Failed to drop 'slack_submissions' table",
      err,
    });
    throw err;
  }
}
