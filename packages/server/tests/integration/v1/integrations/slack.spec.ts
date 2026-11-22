import request from "supertest";
import { afterAll, beforeAll, describe, it } from "vitest";

import app from "../../../../src/app";
import { configManager } from "../../../../src/utils/logchimpConfig";
import { signSlackRequest } from "../../../utils/integrations";

describe("POST /api/v1/integrations/slack/interactions", () => {
  beforeAll(() => {
    Object.defineProperty(configManager, "getConfig", {
      value: () => ({
        ...configManager.getConfig(),
        slackBotToken: "xoxb-test-token",
        slackSigningSecret: "test-secret",
      }),
    });
  });

  afterAll(() => {
    // Reset configuration
    Object.defineProperty(configManager, "getConfig", {
      value: configManager.reload,
    });
  });

  it("returns 200 for valid interaction payload", async () => {
    const payload = JSON.stringify({
      type: "view_closed",
    });

    const rawBody = new URLSearchParams({ payload }).toString();

    const timestamp = String(Date.now() / 1000);
    const signature = signSlackRequest("test-secret", timestamp, rawBody);

    await request(app)
      .post("/api/v1/integrations/slack/interactions")
      .set("x-slack-signature", signature)
      .set("x-slack-request-timestamp", timestamp)
      .send(rawBody)
      .expect(200);
  });

  it("returns 400 for invalid interaction payload", async () => {
    const rawBody = new URLSearchParams({}).toString();

    const timestamp = String(Date.now() / 1000);
    const signature = signSlackRequest("test-secret", timestamp, rawBody);

    await request(app)
      .post("/api/v1/integrations/slack/interactions")
      .set("x-slack-signature", signature)
      .set("x-slack-request-timestamp", timestamp)
      .send(rawBody)
      .expect(400);
  });

  it("returns 401 on invalid signature", async () => {
    const payload = JSON.stringify({
      type: "view_closed",
    });

    const rawBody = new URLSearchParams({ payload }).toString();

    await request(app)
      .post("/api/v1/integrations/slack/interactions")
      .set("x-slack-signature", "invalid-signature")
      .set("x-slack-request-timestamp", String(Date.now() / 1000))
      .send(rawBody)
      .expect(401);
  });
});
