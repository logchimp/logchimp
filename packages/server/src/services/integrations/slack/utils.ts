import { slackQueue } from "../../../worker/tasks/slack";
import logger from "../../../utils/logger";

export const GENERIC_ERROR = "Sorry, something went wrong. Please try again.";

export interface SlackIdentity {
  workspaceId: string;
  externalUserId: string;
}

/**
 * Queue a DM. Never throws: the action that triggered it has already
 * happened, and a failed notice must not turn that into an error.
 */
export async function notifySlackUser(identity: SlackIdentity, text: string) {
  try {
    await slackQueue.sendDirectMessage({
      slackUserId: identity.externalUserId,
      text,
    });
  } catch (err) {
    logger.error({
      code: "SLACK_NOTIFY_FAILED",
      message: `Could not queue a Slack DM: ${(err as Error)?.message}`,
    });
  }
}
