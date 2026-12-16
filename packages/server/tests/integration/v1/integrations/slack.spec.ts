import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../../../../src/app";
import { config } from "../../../../src/utils/logchimpConfig";
import { signSlackRequest } from "../../../utils/integrations";

describe("POST /api/v1/integrations/slack/interactions", () => {
  beforeAll(() => {
    Object.assign(config, {
      slackBotToken: "xoxb-test-token",
      slackSigningSecret: "test-secret",
    });
  });

  afterAll(() => {
    Object.assign(config, {
      slackBotToken: undefined,
      slackSigningSecret: undefined,
    });
  });

  const signatureValidationCases = [
    {
      name: "a missing signing secret",
      signingSecret: undefined,
      timestamp: "current",
      signature: true,
      status: 503,
      body: {
        message: "Slack integration is not configured",
        code: "SLACK_NOT_CONFIGURED",
      },
    },
    {
      name: "a missing timestamp",
      signingSecret: "test-secret",
      timestamp: undefined,
      signature: true,
      status: 401,
      body: {
        message: "Invalid Slack request signature",
        code: "SLACK_SIGNATURE_INVALID",
      },
    },
    {
      name: "a missing signature",
      signingSecret: "test-secret",
      timestamp: "current",
      signature: false,
      status: 401,
      body: {
        message: "Invalid Slack request signature",
        code: "SLACK_SIGNATURE_INVALID",
      },
    },
    {
      name: "an invalid signature",
      signingSecret: "test-secret",
      timestamp: "current",
      signature: "invalid",
      status: 401,
      body: {
        message: "Invalid Slack request signature",
        code: "SLACK_SIGNATURE_INVALID",
      },
    },
    {
      name: "a stale timestamp",
      signingSecret: "test-secret",
      timestamp: "stale",
      signature: true,
      status: 401,
      body: {
        message: "Invalid Slack request signature",
        code: "SLACK_SIGNATURE_INVALID",
      },
    },
    {
      name: "an invalid timestamp",
      signingSecret: "test-secret",
      timestamp: "invalid",
      signature: true,
      status: 401,
      body: {
        message: "Invalid Slack request signature",
        code: "SLACK_SIGNATURE_INVALID",
      },
    },
  ];

  it.each(signatureValidationCases)(
    "rejects requests with $name",
    async ({
      signingSecret,
      timestamp: timestampCase,
      signature,
      status,
      body,
    }) => {
      const payload = JSON.stringify({ type: "view_closed" });
      const rawBody = new URLSearchParams({ payload }).toString();
      const now = Math.floor(Date.now() / 1000);
      const timestamp =
        timestampCase === "current"
          ? String(now)
          : timestampCase === "stale"
            ? String(now - 6 * 60)
            : timestampCase === "invalid"
              ? "not-a-timestamp"
              : undefined;
      const slackSignature =
        signature === "invalid"
          ? "invalid-signature"
          : signature
            ? signSlackRequest("test-secret", timestamp ?? String(now), rawBody)
            : undefined;

      config.slackSigningSecret = signingSecret;

      try {
        const testRequest = request(app).post(
          "/api/v1/integrations/slack/interactions",
        );

        if (slackSignature) {
          testRequest.set("x-slack-signature", slackSignature);
        }
        if (timestamp) {
          testRequest.set("x-slack-request-timestamp", timestamp);
        }

        const response = await testRequest.send(rawBody);

        expect(response.status).toBe(status);
        expect(response.body).toEqual(body);
      } finally {
        config.slackSigningSecret = "test-secret";
      }
    },
  );

  it("returns 400 for invalid interaction payload", async () => {
    const rawBody = new URLSearchParams({}).toString();

    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signSlackRequest("test-secret", timestamp, rawBody);

    const response = await request(app)
      .post("/api/v1/integrations/slack/interactions")
      .set("x-slack-signature", signature)
      .set("x-slack-request-timestamp", timestamp)
      .send(rawBody);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "Invalid Slack interaction payload",
      code: "SLACK_INVALID_PAYLOAD",
    });
  });

  it("returns 200 for valid interaction payload", async () => {
    const payload = JSON.stringify({
      type: "view_closed",
    });

    const rawBody = new URLSearchParams({ payload }).toString();

    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signSlackRequest("test-secret", timestamp, rawBody);

    const response = await request(app)
      .post("/api/v1/integrations/slack/interactions")
      .set("x-slack-signature", signature)
      .set("x-slack-request-timestamp", timestamp)
      .send(rawBody);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({});
  });
});
