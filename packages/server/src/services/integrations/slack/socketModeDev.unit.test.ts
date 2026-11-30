import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  on: vi.fn(),
  start: vi.fn(),
  postEphemeral: vi.fn(),
  open: vi.fn(),
}));

vi.mock("@slack/socket-mode", () => ({
  SocketModeClient: class {
    on = mocks.on;
    start = mocks.start;
  },
}));

vi.mock("./client.service", () => ({
  slackClient: { chat: { postEphemeral: mocks.postEphemeral } },
}));

vi.mock("./feedbackForm.service", () => ({
  FeedbackFormService: class {
    open = mocks.open;
  },
}));

import { GENERIC_ERROR } from "./utils";
import { startLocalSlackSocketMode } from "./socketModeDev";

describe("startLocalSlackSocketMode", () => {
  const originalAppToken = process.env.LOGCHIMP_SLACK_APP_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.start.mockResolvedValue(undefined);
    process.env.LOGCHIMP_SLACK_APP_TOKEN = "xapp-test";
  });

  afterEach(() => {
    if (originalAppToken === undefined) {
      delete process.env.LOGCHIMP_SLACK_APP_TOKEN;
    } else {
      process.env.LOGCHIMP_SLACK_APP_TOKEN = originalAppToken;
    }
    vi.restoreAllMocks();
  });

  it("posts one generic ephemeral error for malformed commands in the invoking channel", async () => {
    startLocalSlackSocketMode();

    const handler = mocks.on.mock.calls.find(
      ([event]) => event === "slash_commands",
    )?.[1];
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    await handler({
      ack: vi.fn(),
      body: { channel_id: "C123", user_id: "U123" },
    });

    expect(mocks.postEphemeral).toHaveBeenCalledTimes(1);
    expect(mocks.postEphemeral).toHaveBeenCalledWith({
      channel: "C123",
      user: "U123",
      text: GENERIC_ERROR,
    });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
