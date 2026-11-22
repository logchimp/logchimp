import express from "express";

import {
  slackRawBody,
  verifySlackRequest,
} from "../../middlewares/integrations/slack";
import * as slack from "../../controllers/integrations/slack/slack";

const router = express.Router();
const SLACK_ROUTE_PREFIX = "/integrations/slack";

router.post(
  `${SLACK_ROUTE_PREFIX}/interactions`,
  slackRawBody,
  verifySlackRequest,
  slack.slackInteractions,
);

export default router;
