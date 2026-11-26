import * as v from "valibot";
import { viewShortcutPayloadSchema } from "./schema";
import { FeedbackFormService } from "./feedbackForm.service";

export class FeedbackShortcutService {
  readonly ID = "logchimp_feedback_shortcut";

  async onShortcut(payload: unknown) {
    const results = v.safeParse(viewShortcutPayloadSchema, payload);
    if (!results.success) {
      return;
    }

    const body = results.output;
    if (body.callback_id !== this.ID) return;

    const feedbackFormService = new FeedbackFormService();
    await feedbackFormService.open({
      triggerId: body.trigger_id,
    });
  }
}
