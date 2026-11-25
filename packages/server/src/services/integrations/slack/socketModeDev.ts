import { SocketModeClient } from "@slack/socket-mode";
import * as v from "valibot";
import { commandBodySchema, viewSubmissionPayloadSchema } from "./schema";
import { FeedbackFormService } from "./feedbackForm.service";
import { slackClient } from "./client.service";
import logger from "../../../utils/logger";
import { GENERIC_ERROR } from "./utils";

const feedbackFormService = new FeedbackFormService();

export function startLocalSlackSocketMode() {
  const appToken = process.env.LOGCHIMP_SLACK_APP_TOKEN; // starts with xapp-
  if (!appToken) {
    logger.error(
      "SLACK_APP_LEVEL_TOKEN is required when LOGCHIMP_SLACK_SOCKET_MODE_DEV=true",
    );
    return null;
  }

  const client = new SocketModeClient({ appToken });

  /**
   * `/logchimp` slash command only opens the feedback form.
   */
  client.on("slash_commands", async ({ ack, body: _body }) => {
    await ack();

    const body = v.safeParse(commandBodySchema, _body);

    try {
      if (!body.success || !body.output?.trigger_id) {
        await slackClient.chat.postEphemeral({
          channel: _body.channel_id,
          user: _body.user_id,
          text: GENERIC_ERROR,
        });
        return;
      }

      await feedbackFormService.open({ triggerId: body.output.trigger_id });
    } catch (err) {
      console.error("Local Socket Mode slash command error:", err);
    }
  });

  client.on("interactive", async ({ ack, body: _body }) => {
    const body = v.safeParse(viewSubmissionPayloadSchema, _body);

    // @ts-expect-error
    switch (body.output.type) {
      case "view_submission": {
        // @ts-expect-error
        const res = await feedbackFormService.onSubmit(body.output);
        await ack(res);
        break;
      }
      default:
        await ack();
        break;
    }
  });

  client
    .start()
    .then(() => {
      console.log("Slack Socket Mode connected for local dev");
    })
    .catch((err) => logger.error(err));

  return client;
}
