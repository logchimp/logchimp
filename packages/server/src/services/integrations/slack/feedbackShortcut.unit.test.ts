import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  error: vi.fn(),
}));

vi.mock("./feedbackForm.service", () => ({
  FeedbackFormService: class {
    open = mocks.open;
  },
}));

vi.mock("../../../utils/logger", () => ({
  default: { error: mocks.error },
}));

import { FeedbackShortcutService } from "./feedbackShortcut.service";

describe("FeedbackShortcutService", () => {
  let feedbackShortcutService: FeedbackShortcutService;

  beforeEach(() => {
    vi.clearAllMocks();
    feedbackShortcutService = new FeedbackShortcutService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("onShortcut", () => {
    const validPayload = {
      type: "shortcut",
      callback_id: "logchimp_feedback_shortcut",
      trigger_id: "trigger123",
      user: { id: "U123", team_id: "T123" },
      team: { id: "T123" },
    };

    it("opens the form for the feedback shortcut", async () => {
      mocks.open.mockResolvedValue({ ok: true });

      await feedbackShortcutService.onShortcut(validPayload);

      expect(mocks.open).toHaveBeenCalledTimes(1);
      expect(mocks.open).toHaveBeenCalledWith({ triggerId: "trigger123" });
      expect(mocks.error).not.toHaveBeenCalled();
    });

    it.each([
      "trigger_expired",
      "trigger_exchanged",
      "invalid_auth",
      "rate_limited",
    ])("catches and logs a '%s' error without throwing", async (message) => {
      const error = new Error(message);
      mocks.open.mockRejectedValue(error);

      await feedbackShortcutService.onShortcut(validPayload);

      expect(mocks.open).toHaveBeenCalledTimes(1);
      expect(mocks.error).toHaveBeenCalledTimes(1);
      expect(mocks.error).toHaveBeenCalledWith({
        code: "SLACK_SHORTCUT_FAILED",
        message: "Failed to open feedback form from Slack shortcut",
        error,
      });
    });

    it("returns early if payload validation fails", async () => {
      await feedbackShortcutService.onShortcut({ type: "invalid" });

      expect(mocks.open).not.toHaveBeenCalled();
      expect(mocks.error).not.toHaveBeenCalled();
    });

    it("returns early if callback_id doesn't match", async () => {
      await feedbackShortcutService.onShortcut({
        ...validPayload,
        callback_id: "different_callback",
      });

      expect(mocks.open).not.toHaveBeenCalled();
      expect(mocks.error).not.toHaveBeenCalled();
    });
  });
});
