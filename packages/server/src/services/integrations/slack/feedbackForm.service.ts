import type { ModalView } from "@slack/web-api";

import { POST_TITLE_MAX_LENGTH } from "../../../constants";
import { slackClient } from "./client.service";

/** Block and action IDs of the feedback form. Errors are keyed by block ID. */
export const FEEDBACK_FORM = {
  titleBlock: "feedback_title",
  titleAction: "title",
  descriptionBlock: "feedback_description",
  descriptionAction: "description",
} as const;

export class FeedbackFormService {
  readonly ID = "logchimp_submit_feedback";

  open({ triggerId }) {
    return slackClient.views.open({
      trigger_id: triggerId,
      view: this.form(),
    });
  }

  form(): ModalView {
    return {
      type: "modal",
      callback_id: this.ID,
      title: this.plain("Submit feedback"),
      submit: this.plain("Submit"),
      close: this.plain("Cancel"),
      blocks: [
        {
          type: "input",
          block_id: FEEDBACK_FORM.titleBlock,
          label: this.plain("Title"),
          element: {
            type: "plain_text_input",
            action_id: FEEDBACK_FORM.titleAction,
            max_length: POST_TITLE_MAX_LENGTH,
            placeholder: this.plain("Summarize your feedback"),
            focus_on_load: true,
          },
        },
        {
          type: "input",
          block_id: FEEDBACK_FORM.descriptionBlock,
          optional: true,
          label: this.plain("Description"),
          element: {
            type: "plain_text_input",
            action_id: FEEDBACK_FORM.descriptionAction,
            multiline: true,
            /** Slack caps a plain text input at 3000 characters. LogChimp sets no limit. */
            max_length: 3000,
            placeholder: this.plain("Add more details (optional)"),
          },
        },
      ],
    };
  }

  private plain(text: string) {
    return { type: "plain_text" as const, text };
  }
}
