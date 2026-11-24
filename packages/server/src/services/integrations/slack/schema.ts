import * as v from "valibot";

export type SlackCommandContext = v.InferOutput<typeof commandBodySchema>;

export const commandBodySchema = v.object({
  command: v.pipe(v.string(), v.nonEmpty()),
  user_id: v.pipe(v.string(), v.nonEmpty()),
  team_id: v.pipe(v.string(), v.nonEmpty()),
  text: v.optional(v.string(), ""),
  trigger_id: v.optional(v.string()),
});
