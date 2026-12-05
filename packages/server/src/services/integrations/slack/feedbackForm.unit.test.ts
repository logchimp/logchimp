import { describe, expect, it } from "vitest";
import { FEEDBACK_FORM, FeedbackFormService } from "./feedbackForm.service";

type Block = Record<string, any>;
const block = (view: { blocks: Block[] }, id: string) =>
  view.blocks.find((b) => b.block_id === id) as Block;

describe("Slack feedback form", () => {
  const feedbackFormService = new FeedbackFormService();
  const view = feedbackFormService.form();

  it("is a modal with the feedback callback ID and submit/cancel buttons", () => {
    expect(view.type).toBe("modal");
    expect(view.callback_id).toBe("logchimp_feedback_form");
    expect(view.submit?.text).toBe("Submit");
    expect(view.close?.text).toBe("Cancel");
  });

  it("fits Slack's 24 character modal title limit", () => {
    expect(view.title.text.length).toBeLessThanOrEqual(24);
  });

  it("has a required single-line title limited to 100 characters", () => {
    const title = block(view, FEEDBACK_FORM.titleBlock);

    expect(title.optional).toBeUndefined();
    expect(title.element.type).toBe("plain_text_input");
    expect(title.element.multiline).toBeUndefined();
    expect(title.element.max_length).toBe(100);
    expect(title.element.action_id).toBe(FEEDBACK_FORM.titleAction);
  });

  it("has an optional multi-line description within Slack's input limit", () => {
    const description = block(view, FEEDBACK_FORM.descriptionBlock);

    expect(description.optional).toBe(true);
    expect(description.element.multiline).toBe(true);
    expect(description.element.max_length).toBe(3000);
  });

  it("carries no private metadata, so nothing can be trusted from it", () => {
    expect(view.private_metadata).toBeUndefined();
  });

  it("returns a fresh object each time", () => {
    expect(feedbackFormService.form()).not.toBe(feedbackFormService.form());
    expect(feedbackFormService.form()).toEqual(feedbackFormService.form());
  });
});

describe("validateFeedbackValues", () => {
  const feedbackFormService = new FeedbackFormService();
  const valid = { title: "A title", description: "", boardId: null };

  it("accepts a title with no description", () => {
    expect(feedbackFormService.validateFeedbackValues(valid)).toEqual({});
  });

  it.each(["", "   ", "\n\t "])("rejects a blank title %j", (title) => {
    expect(
      feedbackFormService.validateFeedbackValues({ ...valid, title }),
    ).toEqual({
      feedback_title: "Please enter a title.",
    });
  });

  it("accepts a title of exactly 100 characters", () => {
    expect(
      feedbackFormService.validateFeedbackValues({
        ...valid,
        title: "a".repeat(100),
      }),
    ).toEqual({});
  });

  it("rejects a title of 101 characters", () => {
    expect(
      feedbackFormService.validateFeedbackValues({
        ...valid,
        title: "a".repeat(101),
      }),
    ).toHaveProperty("feedback_title");
  });

  it("measures the trimmed title, as the server stores it", () => {
    expect(
      feedbackFormService.validateFeedbackValues({
        ...valid,
        title: `  ${"a".repeat(100)}  `,
      }),
    ).toEqual({});
  });

  it("accepts a description of exactly 3000 characters, rejects 3001", () => {
    expect(
      feedbackFormService.validateFeedbackValues({
        ...valid,
        description: "a".repeat(3000),
      }),
    ).toEqual({});
    expect(
      feedbackFormService.validateFeedbackValues({
        ...valid,
        description: "a".repeat(3001),
      }),
    ).toHaveProperty("feedback_description");
  });

  it("reports every problem at once", () => {
    expect(
      feedbackFormService.validateFeedbackValues({
        title: "",
        description: "a".repeat(3001),
      }),
    ).toHaveProperty("feedback_title");
    expect(
      feedbackFormService.validateFeedbackValues({
        title: "",
        description: "a".repeat(3001),
      }),
    ).toHaveProperty("feedback_description");
  });
});
