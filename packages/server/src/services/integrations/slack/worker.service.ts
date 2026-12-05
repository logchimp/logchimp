import * as v from "valibot";

import type {
  CreatePostJobData,
  SlackDirectMessageJobData,
} from "../../../worker/tasks/slack";
import database from "../../../database";
import { slackClient } from "./client.service";
import { getUserByEmail, getUserById } from "../../../repository/user";
import { AuthService } from "../../auth/auth.service";
import {
  computePermissions,
  getUserInfoWithRoles,
} from "../../../middlewares/auth/helpers";
import { createPostRequestBodySchema } from "../../../controllers/post/schema";
import { PostService } from "../../posts/post.service";
import { config } from "../../../utils/logchimpConfig";
import { PostRepository } from "../../../repository/posts";
import { notifySlackUser } from "./utils";
import { validEmail } from "../../../helpers";
import { InvalidEmailError } from "../../auth/errors";

/**
 * Turn a submitted form into a post.
 *
 * Nothing the form carried is trusted for identity or permissions: the user is
 * looked up using user's email from Slack.
 *
 * Safe to run more than once, even at the same time, for the same form: the
 * post and the submission's `completed` status are written together under a
 * row lock, and a completed submission is skipped.
 */
export async function createPostFromSlackForm(data: CreatePostJobData) {
  try {
    const submission = await database("slack_submissions")
      .select()
      .where("view_id", data.viewId)
      .first();

    if (!submission) {
      throw new Error(
        "We couldn't find your submission. Please submit your feedback again.",
      );
    }
    if (submission.status === "completed") return;

    const slackUser = await getSlackUser(submission.slack_user_id);

    // Filter out bots and guests - silently skip instead of erroring
    if (slackUser.is_bot || slackUser.profile.bot_id) {
      return;
    }
    if (slackUser.is_restricted || slackUser.is_ultra_restricted) {
      return;
    }

    const email = slackUser.profile.email;
    if (!validEmail(email)) {
      throw new InvalidEmailError();
    }

    let lcUser = await getUserByEmail(database, email);

    if (!lcUser) {
      const name =
        slackUser.profile.display_name || slackUser.profile.first_name;
      const authService = new AuthService();
      const newUser = await authService.CreateUser(email, {
        user: {
          name,
        },
        options: {
          sendAccountVerificationEmail: false,
        },
      });

      lcUser = await getUserById(database, newUser.userId);
    }

    if (lcUser.isBlocked) {
      // Should we notify the user on slack via ephemeral message?
      throw new Error(
        "Your LogChimp account is blocked, so your feedback could not be submitted.",
      );
    }

    const lcUserWithRoles = await getUserInfoWithRoles(lcUser.userId);

    const permissions = await computePermissions(lcUserWithRoles);
    if (!permissions.includes("post:create")) {
      // Should we notify the user on slack via ephemeral message?
      throw new Error("You don't have permission to create posts in LogChimp.");
    }

    // the same sanitising and title overflow as `POST /api/v1/posts`
    const body = v.parse(createPostRequestBodySchema, {
      title: data.title,
      contentMarkdown: data.description || null,
    });
    const postService = new PostService();
    const { title, description } = postService.titleDescriptionOverflow(
      body.title,
      body.contentMarkdown,
    );
    const { slug, slugId } = postService.generateSlug(title);

    const post = await database.transaction(async (trx) => {
      // Lock the submission: of two runs for the same form, the second waits here
      // and then sees `completed`, so one form can only ever make one post.
      const locked = await trx("slack_submissions")
        .where({ id: submission.id })
        .forUpdate()
        .first();
      if (!locked || locked.status === "completed") return null;

      const postRepository = new PostRepository();
      const created = await postRepository.createPostWithVote(trx, {
        userId: lcUser.userId,
        title,
        slug,
        slugId,
        contentMarkdown: description,
        source: "slack",
      });

      await trx("slack_submissions").where({ id: submission.id }).update({
        user_id: lcUser.userId,
        post_id: created.postId,
        status: "completed",
        error: null,
        updated_at: new Date(),
      });

      return created;
    });

    // someone else finished this form while we were waiting for the lock
    if (!post) return;

    // After the commit and as its own job, so a failed DM is retried on its own
    // and can never create the post a second time.
    const webUrl = config.webUrl?.trim().replace(/\/+$/, "");

    const text = webUrl
      ? `:white_check_mark: Your feedback was submitted. <${webUrl}/posts/${post.slug}|View post>`
      : ":white_check_mark: Your feedback was submitted.";

    await notifySlackUser(
      {
        workspaceId: data.teamId,
        externalUserId: data.slackUserId,
      },
      text,
    );
  } catch (err) {
    await database("slack_submissions")
      .where({ view_id: data.viewId, status: "processing" })
      .update({ status: "failed", updated_at: new Date() });

    throw err;
  }
}

export async function sendDirectMessage(data: SlackDirectMessageJobData) {
  await slackClient.chat.postMessage({
    channel: data.slackUserId,
    text: data.text,
  });
}

async function getSlackUser(userId: string) {
  const res = await slackClient.users.info({ user: userId });
  return res.user;
}
