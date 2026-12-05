import type { ModalView } from "@slack/web-api";
import * as v from "valibot";

import { POST_TITLE_MAX_LENGTH } from "../../../constants";
import { slackClient } from "./client.service";
import {
  type SlackFormSubmissionBody,
  viewSubmissionPayloadSchema,
} from "./schema";
import { GENERIC_ERROR } from "./utils";
import logger from "../../../utils/logger";
import database from "../../../database";
import { slackQueue } from "../../../worker/tasks/slack";

/** Block and action IDs of the feedback form. Errors are keyed by block ID. */
export const FEEDBACK_FORM = {
  titleBlock: "feedback_title",
  titleAction: "title",
  descriptionBlock: "feedback_description",
  descriptionAction: "description",
} as const;

type FeedbackFormResponses =
  | { response_action: "clear" }
  | { response_action: "errors"; errors: Record<string, string> }
  | { response_action: "update"; view: ModalView };

export class FeedbackFormService {
  readonly ID = "logchimp_feedback_form";
  readonly SLACK_POST_DESCRIPTION_MAX_LENGTH = 3000;

  open({ triggerId }) {
    return slackClient.views.open({
      trigger_id: triggerId,
      view: this.form(),
    });
  }

  async onSubmit(payload: unknown): Promise<FeedbackFormResponses> {
    const result = v.safeParse(viewSubmissionPayloadSchema, payload);
    if (!result.success) {
      return {
        response_action: "errors",
        errors: { [FEEDBACK_FORM.titleBlock]: GENERIC_ERROR },
      };
    }

    const body = result.output;
    if (body.view.callback_id !== this.ID) return;

    const teamId = body?.team?.id ?? body?.user?.team_id ?? null;
    const slackUserId = body.user.id;
    const viewId = body.view.id;

    if (!teamId)
      return {
        response_action: "errors",
        errors: { [FEEDBACK_FORM.titleBlock]: GENERIC_ERROR },
      };

    const values = this.readFormValues(body.view.state.values);
    const errors = this.validateFeedbackValues(values);
    if (Object.keys(errors).length > 0) {
      return { response_action: "errors", errors };
    }

    const isNew = await this.createSubmissionWithStatusCheck({
      viewId,
      teamId,
      slackUserId,
    });

    // a double submit: the first one is already being handled
    if (!isNew) return { response_action: "clear" };

    try {
      // queue the form submission
      await slackQueue.createPostFromSlackForm({
        viewId,
        teamId,
        slackUserId,
        title: values.title.trim(),
        description: values.description.trim(),
      });
    } catch (err) {
      logger.error({
        code: "SLACK_SUBMIT_FAILED",
        message: `Could not queue a Slack submission: ${(err as Error)?.message}`,
      });

      // fail it so pressing Submit again can work
      try {
        await this.failSubmission(viewId);
      } catch (err) {
        logger.error({
          code: "SLACK_SUBMISSION_DELETE_FAILED",
          message: `Could not delete a Slack submission: ${(err as Error)?.message}`,
        });
      }

      return {
        response_action: "errors",
        errors: {
          [FEEDBACK_FORM.titleBlock]:
            "Something went wrong on our side. Please try again.",
        },
      };
    }

    return { response_action: "clear" };
  }

  private async createSubmissionWithStatusCheck({
    viewId,
    teamId,
    slackUserId,
  }) {
    const trx = await database.transaction();

    try {
      const existing = await trx("slack_submissions")
        .where({ view_id: viewId })
        .first();

      if (!existing) {
        await trx("slack_submissions").insert({
          id: crypto.randomUUID(),
          view_id: viewId,
          team_id: teamId,
          slack_user_id: slackUserId,
        });
        await trx.commit();
        return true;
      }

      if (existing.status === "failed") {
        const count = await trx("slack_submissions")
          .where({ id: existing.id, status: "failed" })
          .update({ status: "processing", updated_at: new Date() });
        await trx.commit();
        return count >= 1;
      }

      // completed, or still processing: nothing new to queue
      await trx.commit();
      return false;
    } catch (err) {
      await trx.rollback();
      throw err;
    }
  }

  private failSubmission(viewId: string) {
    return database("slack_submissions")
      .where({ view_id: viewId, status: "processing" })
      .update({ status: "failed", updated_at: new Date() });
  }

  /** Read the submitted fields out of a `view_submission` payload's state. */
  private readFormValues(
    values: SlackFormSubmissionBody["view"]["state"]["values"],
  ) {
    return {
      title:
        values?.[FEEDBACK_FORM.titleBlock]?.[FEEDBACK_FORM.titleAction].value ??
        "",
      description:
        values?.[FEEDBACK_FORM.descriptionBlock]?.[
          FEEDBACK_FORM.descriptionAction
        ].value ?? "",
    };
  }

  /** Validation errors keyed by block ID, as Slack's `response_action: "errors"` wants. */
  validateFeedbackValues(
    values: ReturnType<typeof this.readFormValues>,
  ): Record<string, string> {
    const errors: Record<string, string> = {};

    const title = values.title.trim();
    if (!title) {
      errors[FEEDBACK_FORM.titleBlock] = "Please enter a title.";
    } else if (title.length > POST_TITLE_MAX_LENGTH) {
      errors[FEEDBACK_FORM.titleBlock] =
        `The title can be at most ${POST_TITLE_MAX_LENGTH} characters.`;
    }

    if (values.description.length > this.SLACK_POST_DESCRIPTION_MAX_LENGTH) {
      errors[FEEDBACK_FORM.descriptionBlock] =
        `The description can be at most ${this.SLACK_POST_DESCRIPTION_MAX_LENGTH} characters.`;
    }

    return errors;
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
            max_length: this.SLACK_POST_DESCRIPTION_MAX_LENGTH,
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
