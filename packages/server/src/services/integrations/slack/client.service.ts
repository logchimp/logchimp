import { WebClient } from "@slack/web-api";

import { config } from "../../../utils/logchimpConfig";

export const slackClient = new WebClient(config.slackBotToken);
