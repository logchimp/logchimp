import type { Request, Response } from "express";
import * as v from "valibot";

import { getRawRequestBody } from "../../../helpers";
import { parsePayload } from "./schema";
import { commandBodySchema } from "../../../services/integrations/slack/schema";
import { slackClient } from "../../../services/integrations/slack/client.service";
import { GENERIC_ERROR } from "../../../services/integrations/slack/utils";
import {
  FEEDBACK_FORM,
  FeedbackFormService,
} from "../../../services/integrations/slack/feedbackForm.service";
import { FeedbackShortcutService } from "../../../services/integrations/slack/feedbackShortcut.service";
import logger from "../../../utils/logger";

const feedbackFormService = new FeedbackFormService();
const feedbackShortcutService = new FeedbackShortcutService();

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
    case "shortcut": {
      try {
        await feedbackShortcutService.onShortcut(payload);
      } catch (error) {
        logger.error({
          code: "SLACK_INTERACTION_FAILED",
          message: "Failed to process Slack interaction type 'shortcut'",
          error,
        });
      }
      res.status(200).send();
      break;
    }
    case "view_submission": {
      let feedbackFormResponse: Awaited<
        ReturnType<FeedbackFormService["onSubmit"]>
      >;
      try {
        feedbackFormResponse = await feedbackFormService.onSubmit(payload);
      } catch (error) {
        logger.error({
          code: "SLACK_VIEW_SUBMISSION_FAILED",
          message: "Failed to process Slack interaction type 'view_submission'",
          error,
        });
        feedbackFormResponse = {
          response_action: "errors",
          errors: { [FEEDBACK_FORM.titleBlock]: GENERIC_ERROR },
        };
      }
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
 *
 * Always, acknowledge with an empty 200 even if that reply fails;
 * Slack has already accepted the command and would otherwise show
 * its own error (or post this response body) on top of ours.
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

  const { trigger_id, channel_id, user_id } = body.output;

  if (trigger_id) {
    try {
      await feedbackFormService.open({ triggerId: trigger_id });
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

  if (channel_id) {
    try {
      await slackClient.chat.postEphemeral({
        channel: channel_id,
        user: user_id,
        text: GENERIC_ERROR,
      });
    } catch (error) {
      logger.error({
        code: "SLACK_POST_EPHEMERAL_FAILED",
        message: "Failed to post ephemeral message to Slack",
        error,
      });
    }
  }

  res.status(200).send();
}
