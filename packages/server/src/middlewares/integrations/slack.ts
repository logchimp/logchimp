import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";

import { SlackSignatureService } from "../../services/integrations/slack/slack.service";
import { configManager } from "../../utils/logchimpConfig";
import logger from "../../utils/logger";

const slackSignatureService = new SlackSignatureService();

export const slackRawBody = express.raw({ type: () => true, limit: "512kb" });

/**
 * Answer 503 when the integration is not configured, otherwise verify the
 * Slack signature and replay window. Nothing else may run before this.
 */
export function verifySlackRequest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!slackSignatureService.isConfigured()) {
    res.status(503).send({
      message: "Slack integration is not configured",
      code: "SLACK_NOT_CONFIGURED",
    });
    return;
  }

  const result = slackSignatureService.verifySignature({
    signingSecret: configManager.getConfig().slackSigningSecret,
    signature: req.header("x-slack-signature"),
    timestamp: req.header("x-slack-request-timestamp"),
    rawBody: Buffer.isBuffer(req.body) ? req.body : "",
  });

  if ("reason" in result) {
    logger.warn({
      code: "SLACK_SIGNATURE_INVALID",
      message: `Rejected Slack request: ${result.reason}`,
    });

    res.status(401).send({
      message: "Invalid Slack request signature",
      code: "SLACK_SIGNATURE_INVALID",
    });
    return;
  }

  next();
}
