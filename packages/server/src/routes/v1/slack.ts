import express from "express";

import { verifySlackRequest } from "../../middlewares/integrations/slack";
import * as slack from "../../controllers/integrations/slack/slack";

const router = express.Router();
const SLACK_ROUTE_PREFIX = "/integrations/slack";

router.post(
  `${SLACK_ROUTE_PREFIX}/interactions`,
  verifySlackRequest,
  slack.slackInteractions,
);
router.post(
  `${SLACK_ROUTE_PREFIX}/commands`,
  slackRawBody,
  verifySlackRequest,
  slack.slackCommands,
);

export default router;
