import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const mocks = vi.hoisted(() => ({
  onShortcut: vi.fn(),
  onSubmit: vi.fn(),
  error: vi.fn(),
}));

vi.mock(
  "../../../services/integrations/slack/feedbackShortcut.service",
  () => ({
    FeedbackShortcutService: class {
      onShortcut = mocks.onShortcut;
    },
  }),
);

vi.mock("../../../services/integrations/slack/feedbackForm.service", () => ({
  FEEDBACK_FORM: {
    titleBlock: "feedback_title",
    titleAction: "title",
    descriptionBlock: "feedback_description",
    descriptionAction: "description",
  },
  FeedbackFormService: class {
    onSubmit = mocks.onSubmit;
  },
}));

vi.mock("../../../services/integrations/slack/client.service", () => ({
  slackClient: {
    chat: {
      postEphemeral: vi.fn(),
    },
  },
}));

vi.mock("../../../utils/logger", () => ({
  default: { error: mocks.error },
}));

import { slackInteractions } from "./slack";

const interactionBody = (payload: Record<string, unknown>) =>
  Buffer.from(
    new URLSearchParams({ payload: JSON.stringify(payload) }).toString(),
  );

describe("slackInteractions", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let mockSend: ReturnType<typeof vi.fn>;
  let mockStatus: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockSend = vi.fn().mockReturnThis();
    mockStatus = vi.fn().mockReturnValue({ send: mockSend });

    req = {
      body: interactionBody({ type: "shortcut" }),
    };
    res = {
      status: mockStatus,
      send: mockSend,
    } as unknown as Partial<Response>;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("dispatches shortcut interactions and acknowledges them", async () => {
    mocks.onShortcut.mockResolvedValue(undefined);

    await slackInteractions(req as Request, res as Response);

    expect(mocks.onShortcut).toHaveBeenCalledWith({ type: "shortcut" });
    expect(mockStatus).toHaveBeenCalledWith(200);
    expect(mockSend).toHaveBeenCalledWith();
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("still acknowledges when the shortcut handler rejects unexpectedly", async () => {
    const error = new Error("boom");
    mocks.onShortcut.mockRejectedValue(error);

    await slackInteractions(req as Request, res as Response);

    expect(mocks.error).toHaveBeenCalledWith({
      code: "SLACK_INTERACTION_FAILED",
      message: "Failed to process Slack interaction type 'shortcut'",
      error,
    });
    expect(mockStatus).toHaveBeenCalledWith(200);
    expect(mockSend).toHaveBeenCalledWith();
  });
});
