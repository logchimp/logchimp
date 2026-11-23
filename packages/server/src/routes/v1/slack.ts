import express from "express";

import { verifySlackRequest } from "../../middlewares/integrations/slack";
import * as slack from "../../controllers/integrations/slack/slack";
import { startLocalSlackSocketMode } from "../../services/integrations/slack/socketModeDev";

const router = express.Router();
const SLACK_ROUTE_PREFIX = "/integrations/slack";

startLocalSlackSocketMode();

router.post(
  `${SLACK_ROUTE_PREFIX}/interactions`,
  verifySlackRequest,
  slack.slackInteractions,
);
router.post(
  `${SLACK_ROUTE_PREFIX}/commands`,
  verifySlackRequest,
  slack.slackCommands,
);

export default router;
