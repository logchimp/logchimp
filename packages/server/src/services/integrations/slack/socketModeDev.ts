import { SocketModeClient } from "@slack/socket-mode";
import { SlackCommandService } from "./command.service";
import { slackClient } from "./client.service";
import logger from "../../../utils/logger";

const slackCommandService = new SlackCommandService();

export function startLocalSlackSocketMode() {
  const appToken = process.env.LOGCHIMP_SLACK_APP_TOKEN; // starts with xapp-
  if (!appToken) {
    logger.error(
      "SLACK_APP_LEVEL_TOKEN is required when LOGCHIMP_SLACK_SOCKET_MODE_DEV=true",
    );
    return null;
  }

  const client = new SocketModeClient({ appToken });

  client.on("slash_commands", async ({ ack, body }) => {
    await ack();

    try {
      console.log("Received slash command:", body.command, body.text);

      const parsed = slackCommandService.parse(body.text);
      console.log({ ...parsed });

      let text = "";

      if (parsed.kind === "unknown") {
        text = `Unknown command \`${parsed.input}\`.\n\n${slackCommandService.buildHelpText()}`;
      } else {
        text = slackCommandService.buildHelpText();
      }

      await slackClient.chat.postEphemeral({
        channel: body.channel_id,
        user: body.user_id,
        text,
      });
    } catch (err) {
      console.error("Local Socket Mode slash command error:", err);
    }
  });

  client.on("interactive", async ({ ack, payload }) => {
    await ack();
    try {
      console.log("Received interaction:", payload);
      // await handleInteraction(payload);
    } catch (err) {
      console.error("Local Socket Mode interaction error:", err);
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
