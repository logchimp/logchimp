import * as v from "valibot";

export type SlackCommandContext = v.InferOutput<typeof commandBodySchema>;

export const commandBodySchema = v.object({
  command: v.pipe(v.string(), v.nonEmpty()),
  channel_id: v.optional(v.pipe(v.string(), v.nonEmpty())),
  user_id: v.pipe(v.string(), v.nonEmpty()),
  team_id: v.pipe(v.string(), v.nonEmpty()),
  text: v.optional(v.string(), ""),
  trigger_id: v.optional(v.string()),
});

const user = v.looseObject({
  id: v.pipe(v.string(), v.nonEmpty()),
  name: v.optional(v.string()),
  username: v.optional(v.string()),
  team_id: v.optional(v.string()),
});

const team = v.looseObject({
  id: v.pipe(v.string(), v.nonEmpty()),
  domain: v.optional(v.string()),
});

const slackInteractiveBodyBase = v.looseObject({
  user,
  team: v.optional(team),
});

export type SlackFormSubmissionBody = v.InferOutput<
  typeof viewSubmissionPayloadSchema
>;
export const viewSubmissionPayloadSchema = v.looseObject({
  ...slackInteractiveBodyBase.entries,
  type: v.literal("view_submission"),
  view: v.looseObject({
    id: v.pipe(v.string(), v.nonEmpty()),
    type: v.pipe(v.string(), v.nonEmpty()),
    callback_id: v.optional(v.string()),
    state: v.optional(
      v.looseObject({
        values: v.optional(v.record(v.string(), v.any()), {}),
      }),
    ),
  }),
});

export const viewShortcutPayloadSchema = v.looseObject({
  ...slackInteractiveBodyBase.entries,
  type: v.literal("shortcut"),
  callback_id: v.pipe(v.string(), v.nonEmpty()),
  trigger_id: v.pipe(v.string(), v.nonEmpty()),
});
