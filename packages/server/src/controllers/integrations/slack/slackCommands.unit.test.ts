import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  postEphemeral: vi.fn(),
  error: vi.fn(),
}));

vi.mock("../../../services/integrations/slack/feedbackForm.service", () => ({
  FEEDBACK_FORM: {
    titleBlock: "feedback_title",
    titleAction: "title",
    descriptionBlock: "feedback_description",
    descriptionAction: "description",
  },
  FeedbackFormService: class {
    open = mocks.open;
  },
}));

vi.mock("../../../services/integrations/slack/client.service", () => ({
  slackClient: {
    chat: {
      postEphemeral: mocks.postEphemeral,
    },
  },
}));

vi.mock("../../../utils/logger", () => ({
  default: { error: mocks.error },
}));

import { GENERIC_ERROR } from "../../../services/integrations/slack/utils";
import { slackCommands } from "./slack";

const commandBody = (fields: Record<string, string | undefined> = {}) => {
  const params = new URLSearchParams({
    command: "/logchimp",
    channel_id: "C123",
    user_id: "U123",
    team_id: "T123",
    ...fields,
  });

  // URLSearchParams stringifies `undefined`; drop those keys instead.
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) params.delete(key);
  }

  return Buffer.from(params.toString());
};

describe("slackCommands", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let mockSend: ReturnType<typeof vi.fn>;
  let mockStatus: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.postEphemeral.mockResolvedValue({ ok: true });

    mockSend = vi.fn().mockReturnThis();
    mockStatus = vi.fn().mockReturnValue({ send: mockSend });

    req = {
      body: commandBody({ trigger_id: "trigger123" }),
    };
    res = {
      status: mockStatus,
      send: mockSend,
    } as unknown as Partial<Response>;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("when views.open succeeds", () => {
    it("returns 200 without posting an ephemeral message", async () => {
      mocks.open.mockResolvedValue({ ok: true });

      await slackCommands(req as Request, res as Response);

      expect(mocks.open).toHaveBeenCalledWith({ triggerId: "trigger123" });
      expect(mockStatus).toHaveBeenCalledWith(200);
      expect(mockSend).toHaveBeenCalledWith();
      expect(mocks.postEphemeral).not.toHaveBeenCalled();
    });
  });

  describe("when views.open fails", () => {
    it("logs the error, posts an ephemeral error message, and returns 200", async () => {
      const error = new Error("trigger_expired");
      mocks.open.mockRejectedValue(error);

      await slackCommands(req as Request, res as Response);

      expect(mocks.error).toHaveBeenCalledWith({
        code: "SLACK_VIEW_OPEN_FAILED",
        message: "Failed to open Slack feedback form",
        error,
      });
      expect(mocks.postEphemeral).toHaveBeenCalledWith({
        channel: "C123",
        user: "U123",
        text: GENERIC_ERROR,
      });
      expect(mockStatus).toHaveBeenCalledWith(200);
      expect(mockSend).toHaveBeenCalledWith();
    });

    it("still returns 200 when the ephemeral message also fails", async () => {
      const openError = new Error("trigger_expired");
      const postError = new Error("channel_not_found");

      mocks.open.mockRejectedValue(openError);
      mocks.postEphemeral.mockRejectedValue(postError);

      await slackCommands(req as Request, res as Response);

      expect(mocks.error).toHaveBeenCalledTimes(2);
      expect(mocks.error).toHaveBeenNthCalledWith(1, {
        code: "SLACK_VIEW_OPEN_FAILED",
        message: "Failed to open Slack feedback form",
        error: openError,
      });
      expect(mocks.error).toHaveBeenNthCalledWith(2, {
        code: "SLACK_POST_EPHEMERAL_FAILED",
        message: "Failed to post ephemeral message to Slack",
        error: postError,
      });
      expect(mockStatus).toHaveBeenCalledWith(200);
      expect(mockSend).toHaveBeenCalledWith();
    });
  });

  describe("when there is no trigger_id", () => {
    it("posts an ephemeral error and returns 200", async () => {
      req.body = commandBody({ command: "/logchimp" });

      await slackCommands(req as Request, res as Response);

      expect(mocks.open).not.toHaveBeenCalled();
      expect(mocks.postEphemeral).toHaveBeenCalledWith({
        channel: "C123",
        user: "U123",
        text: GENERIC_ERROR,
      });
      expect(mockStatus).toHaveBeenCalledWith(200);
      expect(mockSend).toHaveBeenCalledWith();
    });
  });

  describe("when Slack does not send a channel_id", () => {
    it("still opens the form", async () => {
      req.body = commandBody({
        channel_id: undefined,
        trigger_id: "trigger123",
      });
      mocks.open.mockResolvedValue({ ok: true });

      await slackCommands(req as Request, res as Response);

      expect(mocks.open).toHaveBeenCalledWith({ triggerId: "trigger123" });
      expect(mocks.postEphemeral).not.toHaveBeenCalled();
      expect(mockStatus).toHaveBeenCalledWith(200);
    });

    it("skips the ephemeral fallback when views.open fails", async () => {
      req.body = commandBody({
        channel_id: undefined,
        trigger_id: "trigger123",
      });
      const error = new Error("trigger_expired");
      mocks.open.mockRejectedValue(error);

      await slackCommands(req as Request, res as Response);

      expect(mocks.error).toHaveBeenCalledWith({
        code: "SLACK_VIEW_OPEN_FAILED",
        message: "Failed to open Slack feedback form",
        error,
      });
      expect(mocks.postEphemeral).not.toHaveBeenCalled();
      expect(mockStatus).toHaveBeenCalledWith(200);
    });
  });

  describe("when the request body is invalid", () => {
    it("returns 400 without posting an ephemeral message", async () => {
      req.body = Buffer.from("command=/logchimp");

      await slackCommands(req as Request, res as Response);

      expect(mockStatus).toHaveBeenCalledWith(400);
      expect(mocks.open).not.toHaveBeenCalled();
      expect(mocks.postEphemeral).not.toHaveBeenCalled();
    });
  });
});
