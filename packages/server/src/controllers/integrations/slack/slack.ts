import type { Request, Response } from "express";
import * as v from "valibot";

import { getRawRequestBody } from "../../../helpers";
import { parsePayload } from "./schema";
import { commandBodySchema } from "../../../services/integrations/slack/schema";
import { slackClient } from "../../../services/integrations/slack/client.service";
import { GENERIC_ERROR } from "../../../services/integrations/slack/utils";
import { FeedbackFormService } from "../../../services/integrations/slack/feedbackForm.service";
import logger from "../../../utils/logger";

const feedbackFormService = new FeedbackFormService();

/*
 * Dispatches on the payload type. Slack retries on non-2xx, so anything we
 * don't handle is acknowledged with 200 rather than failed.
 */
export async function slackInteractions(req: Request, res: Response) {
  const payload = parsePayload(getRawRequestBody(req));
  if (!payload) {
    res.status(400).send({
      message: "Invalid Slack interaction payload",
      code: "SLACK_INVALID_PAYLOAD",
    });
    return;
  }

  switch (payload.type) {
    case "view_submission": {
      const feedbackFormResponse = await feedbackFormService.onSubmit(payload);
      res.status(200).send(feedbackFormResponse);
      return;
    }
    default:
      res.status(200).send();
      break;
  }
}

/**
 * Slash commands arrive as a flat form body, not a `payload` field. Slack
 * shows our HTTP response to the caller, so it must come within 3 seconds.
 */
export async function slackCommands(req: Request, res: Response) {
  const body = v.safeParse(
    commandBodySchema,
    Object.fromEntries(new URLSearchParams(getRawRequestBody(req))),
  );
  if (!body.success) {
    res.status(400).send({
      message: "Invalid slash command body",
      code: "SLACK_INVALID_COMMAND",
    });
    return;
  }

  if (body.output.trigger_id) {
    try {
      await feedbackFormService.open({ triggerId: body.output.trigger_id });
      res.status(200).send();
      return;
    } catch (error) {
      logger.error({
        code: "SLACK_VIEW_OPEN_FAILED",
        message: "Failed to open Slack feedback form",
        error,
      });
    }
  }

  try {
    await slackClient.chat.postEphemeral({
      // @ts-expect-error
      channel: body.output.channel_id,
      user: body.output.user_id,
      text: GENERIC_ERROR,
    });
  } catch (error) {
    logger.error({
      code: "SLACK_POST_EPHEMERAL_FAILED",
      message: "Failed to post ephemeral message to Slack",
      error,
    });
  }

  res.sendStatus(400);
}
