import type { Request, Response } from "express";
import * as v from "valibot";

import { getSlackRawBody } from "./utils";

/**
 * Slack sends many interaction types to one URL. Only `type` is required;
 * everything else is read per type by that type's handler, and extra fields
 * are ignored.
 */
const interactionPayloadSchema = v.looseObject({
  type: v.pipe(v.string(), v.nonEmpty()),
  callback_id: v.optional(v.string()),
});

export type SlackInteractionPayload = v.InferOutput<
  typeof interactionPayloadSchema
>;

function parsePayload(rawBody: string): SlackInteractionPayload | null {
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

/*
 * Dispatches on the payload type. Slack retries on non-2xx, so anything we
 * don't handle is acknowledged with 200 rather than failed.
 */
export function slackInteractions(req: Request, res: Response) {
  const payload = parsePayload(getSlackRawBody(req));
  if (!payload) {
    res.status(400).send({
      message: "Invalid Slack interaction payload",
      code: "SLACK_INVALID_PAYLOAD",
    });
    return;
  }

  // Handlers for `shortcut`, `view_submission` and `block_actions` (the
  // feedback form) arrive in later PRs, `message_action` in a later phase.
  // Every other type, e.g. `view_closed`, is acknowledged and ignored.
  res.status(200).send();
}
