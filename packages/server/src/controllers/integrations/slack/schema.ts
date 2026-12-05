import * as v from "valibot";

/**
 * Slack sends many interaction types to one URL. Only `type` is required;
 * everything else is read per type by that type's handler, and extra fields
 * are ignored.
 */
const interactionPayloadSchema = v.looseObject({
  type: v.pipe(v.string(), v.nonEmpty()),
  callback_id: v.optional(v.string()),
});

type SlackInteractionPayload = v.InferOutput<typeof interactionPayloadSchema>;

export function parsePayload(rawBody: string): SlackInteractionPayload | null {
  const field = new URLSearchParams(rawBody).get("payload");
  if (!field) return null;

  let json: unknown;
  try {
    json = JSON.parse(field);
  } catch (_err) {
    return null;
  }

  const result = v.safeParse(interactionPayloadSchema, json);
  return result.success ? result.output : null;
}
