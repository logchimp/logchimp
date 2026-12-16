import type { Request, Response } from "express";

import { getRawRequestBody } from "../../../helpers";
import { parsePayload } from "./schema";

/*
 * Dispatches on the payload type. Slack retries on non-2xx, so anything we
 * don't handle is acknowledged with 200 rather than failed.
 */
export function slackInteractions(req: Request, res: Response) {
  const payload = parsePayload(getRawRequestBody(req));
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
