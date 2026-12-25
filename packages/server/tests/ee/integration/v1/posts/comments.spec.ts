import { describe, afterAll, beforeAll, expect, it, vi } from "vitest";
import supertest from "supertest";
import { faker } from "@faker-js/faker";
import { v4 as uuidv4 } from "uuid";
import type { components } from "@logchimp/api-ts-types";

import app from "../../../utils/app";
import { createUser } from "../../../../utils/seed/user";
import * as labsService from "../../../../../src/ee/services/settings/labs";
import {
  comment as generateComment,
  post as generatePost,
} from "../../../../utils/generators";

import { removeRoleFromUserId } from "../../../../utils/roles";
import { licenseService } from "../../../../../src/ee/do-not-remove/services/LicenseService";
import { ENTERPRISE_LICENSE } from "../../../utils";
import { createRoleWithPermissions } from "../../../../utils/createRoleWithPermissions";
import database from "../../../../../src/database";
import error from "../../../../../src/errorResponse.json";

describe("POST /api/v1/posts/:post_id/comments", () => {
  beforeAll(() => {
    vi.spyOn(labsService, "isFeatureEnabled").mockResolvedValue(true);
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw 'INVALID_AUTH_HEADER'", async () => {
    const res = await supertest(app).post(`/api/v1/posts/${uuidv4()}/comments`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw 'INVALID_TOKEN'", async () => {
    const res = await supertest(app)
      .post(`/api/v1/posts/${uuidv4()}/comments`)
      .set("Authorization", `Bearer fakeToken`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_TOKEN");
  });

  it("should throw 'POST_NOT_FOUND'", async () => {
    const { user: authUser } = await createUser();

    const res = await supertest(app)
      .post(`/api/v1/posts/${uuidv4()}/comments`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("POST_NOT_FOUND");
  });

  it("should throw 'COMMENT_BODY_MISSING'", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );

    const res = await supertest(app)
      .post(`/api/v1/posts/${post.postId}/comments`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(res.body.errors[0].code).toBe("COMMENT_BODY_MISSING");
  });

  it("should throw error 'ACCESS_DENIED' when user lacks 'comment:create' permission", async () => {
    const { user } = await createUser({
      isVerified: true,
    });
    const post = await generatePost(
      {
        userId: user.userId,
      },
      true,
    );

    // Remove '@everyone' role to strip all permissions so authorize middleware blocks
    await removeRoleFromUserId(user.userId, {
      name: "@everyone",
      isSystem: true,
    });

    const response = await supertest(app)
      .post(`/api/v1/posts/${post.postId}/comments`)
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        body: "test comment",
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("ACCESS_DENIED");
  });

  it("should create a comment", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const commentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .post(`/api/v1/posts/${post.postId}/comments`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: commentBody,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(201);
    const { author, comment } = res.body.activity;

    // check author details
    expect(author.userId).toBe(authUser.userId);
    expect(author.username).toBe(authUser.username);

    // check comment details
    expect(comment.isEdited).toBeFalsy();
    expect(comment.body).toBe(commentBody);
    expect(comment.parent_id).toBeNull();
  });

  it("should create a comment without parent_id if the parent comment doesn't exists", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const commentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .post(`/api/v1/posts/${post.postId}/comments`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        parent_id: uuidv4(),
        body: commentBody,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(201);
    const { author, comment } = res.body.activity;

    // check author details
    expect(author.userId).toBe(authUser.userId);
    expect(author.username).toBe(authUser.username);

    // check comment details
    expect(comment.isEdited).toBeFalsy();
    expect(comment.body).toBe(commentBody);
    expect(comment.parent_id).toBeNull();
  });

  it("should reply to an already existing comment", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );

    // create parent comment
    const { comment: parentComment } = await generateComment(
      authUser.userId,
      post.postId,
    );

    // create child comment
    const commentBody = faker.lorem.sentence();
    const res = await supertest(app)
      .post(`/api/v1/posts/${post.postId}/comments`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        parent_id: parentComment.id,
        body: commentBody,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(201);
    const { author, comment: childComment } = res.body.activity;

    // check author details
    expect(author.userId).toBe(authUser.userId);
    expect(author.username).toBe(authUser.username);

    // check comment details
    expect(childComment.isEdited).toBeFalsy();
    expect(childComment.body).toBe(commentBody);
    expect(childComment.parent_id).toBe(parentComment.id);
  });
});

describe("PUT /api/v1/posts/:post_id/comments/:comment_id", () => {
  beforeAll(() => {
    vi.spyOn(labsService, "isFeatureEnabled").mockResolvedValue(true);
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw 'INVALID_AUTH_HEADER'", async () => {
    const res = await supertest(app).put(
      `/api/v1/posts/${uuidv4()}/comments/${uuidv4()}`,
    );

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw 'INVALID_TOKEN'", async () => {
    const res = await supertest(app)
      .put(`/api/v1/posts/${uuidv4()}/comments/${uuidv4()}`)
      .set("Authorization", `Bearer fakeToken`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_TOKEN");
  });

  it("should throw 'POST_NOT_FOUND'", async () => {
    const { user: authUser } = await createUser();

    const res = await supertest(app)
      .put(`/api/v1/posts/${uuidv4()}/comments/${uuidv4()}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("POST_NOT_FOUND");
  });

  it("should throw 'COMMENT_NOT_FOUND'", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${uuidv4()}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("COMMENT_NOT_FOUND");
  });

  it("should throw error 'COMMENT_BODY_MISSING'", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const { comment } = await generateComment(authUser.userId, post.postId);

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(res.body.errors[0].code).toBe("COMMENT_BODY_MISSING");
  });

  it("should throw error 'ACCESS_DENIED' when user lacks 'comment:update' permission", async () => {
    const { user } = await createUser({
      isVerified: true,
    });
    const post = await generatePost({ userId: user.userId }, true);
    const { comment } = await generateComment(user.userId, post.postId);
    const newCommentBody = faker.lorem.sentence();

    // Remove '@everyone' role to strip all permissions so authorize middleware blocks
    await removeRoleFromUserId(user.userId, {
      name: "@everyone",
      isSystem: true,
    });

    const response = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({
        body: newCommentBody,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("ACCESS_DENIED");
  });

  it("should throw 'UNAUTHORIZED_NOT_AUTHOR'", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const { comment } = await generateComment(authUser.userId, post.postId);

    const newCommentBody = faker.lorem.sentence();

    const { user: anotherAuthUser } = await createUser();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${anotherAuthUser.authToken}`)
      .send({
        body: newCommentBody,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("UNAUTHORIZED_NOT_AUTHOR");
  });

  it("should update a comment", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const { comment } = await generateComment(authUser.userId, post.postId);

    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
      });

    const { comment: updatedComment } = res.body;

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);
    expect(updatedComment.is_edited).toBeTruthy();
    expect(updatedComment.created_at).not.toBe(updatedComment.edited_at);
    expect(updatedComment.body).toBe(newCommentBody);
    // expect(updatedComment.is_internal).toBe(false);
  });

  it("should update a public comment on the 'pro' plan", async () => {
    vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
      ...ENTERPRISE_LICENSE,
      subscription_type: "pro",
      hierarchy: 1,
    });

    const { user: authUser } = await createUser();
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(authUser.userId, post.postId);
    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
      });

    const { comment: updatedComment } = res.body;

    expect(res.status).toBe(200);
    expect(updatedComment.body).toBe(newCommentBody);
    expect(updatedComment.is_internal).toBe(false);
  });

  it("should throw 'NOT_ENOUGH_PERMISSION' when author without 'comment:create_internal' converts a public comment to internal", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(authUser.userId, post.postId);

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: faker.lorem.sentence(),
        is_internal: true,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(false);
  });

  it("should throw 'NOT_ENOUGH_PERMISSION' when author without 'comment:create_internal' edits an internal comment", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(
      authUser.userId,
      post.postId,
      null,
      true,
    );

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: faker.lorem.sentence(),
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(true);
    expect(persisted.body).toBe(comment.body);
  });

  it("should throw 'NOT_ENOUGH_PERMISSION' when author without 'comment:create_internal' converts an internal comment to public", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(
      authUser.userId,
      post.postId,
      null,
      true,
    );

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: faker.lorem.sentence(),
        is_internal: false,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(true);
  });

  it("should throw 'LICENSE_INSUFFICIENT_TIER' when converting a public comment to internal on the 'pro' plan", async () => {
    vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
      ...ENTERPRISE_LICENSE,
      subscription_type: "pro",
      hierarchy: 1,
    });

    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, [
      "comment:create_internal",
    ]);
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(authUser.userId, post.postId);

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: faker.lorem.sentence(),
        is_internal: true,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("LICENSE_INSUFFICIENT_TIER");

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(false);
  });

  it("should throw 'LICENSE_INSUFFICIENT_TIER' when editing an internal comment on the 'pro' plan", async () => {
    vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
      ...ENTERPRISE_LICENSE,
      subscription_type: "pro",
      hierarchy: 1,
    });

    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, [
      "comment:create_internal",
    ]);
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(
      authUser.userId,
      post.postId,
      null,
      true,
    );

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: faker.lorem.sentence(),
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("LICENSE_INSUFFICIENT_TIER");

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(true);
    expect(persisted.body).toBe(comment.body);
  });

  it("should throw 'LICENSE_INSUFFICIENT_TIER' when converting an internal comment to public on the 'pro' plan", async () => {
    vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
      ...ENTERPRISE_LICENSE,
      subscription_type: "pro",
      hierarchy: 1,
    });

    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, [
      "comment:create_internal",
    ]);
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(
      authUser.userId,
      post.postId,
      null,
      true,
    );

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: faker.lorem.sentence(),
        is_internal: false,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("LICENSE_INSUFFICIENT_TIER");

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(true);
  });

  it("should update an internal comment on the 'business' plan when user has 'comment:create_internal' permission", async () => {
    vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
      ...ENTERPRISE_LICENSE,
      subscription_type: "business",
      hierarchy: 2,
    });

    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, [
      "comment:create_internal",
    ]);
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(
      authUser.userId,
      post.postId,
      null,
      true,
    );
    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
      });

    expect(res.status).toBe(200);
    expect(res.body.comment.body).toBe(newCommentBody);
    expect(res.body.comment.is_internal).toBe(true);
  });

  it("should convert a public comment to internal when user has 'comment:create_internal' permission", async () => {
    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, [
      "comment:create_internal",
    ]);
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(authUser.userId, post.postId);
    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
        is_internal: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.comment.body).toBe(newCommentBody);
    expect(res.body.comment.is_internal).toBe(true);

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(true);
  });

  it("should convert an internal comment to public when user has 'comment:create_internal' permission", async () => {
    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, [
      "comment:create_internal",
    ]);
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(
      authUser.userId,
      post.postId,
      null,
      true,
    );
    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
        is_internal: false,
      });

    expect(res.status).toBe(200);
    expect(res.body.comment.body).toBe(newCommentBody);
    expect(res.body.comment.is_internal).toBe(false);

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(false);
  });

  it("should preserve is_internal when updating an internal comment without is_internal in the request body", async () => {
    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, [
      "comment:create_internal",
    ]);
    const post = await generatePost({ userId: authUser.userId }, true);
    const { comment } = await generateComment(
      authUser.userId,
      post.postId,
      null,
      true,
    );
    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
      });

    expect(res.status).toBe(200);
    expect(res.body.comment.body).toBe(newCommentBody);
    expect(res.body.comment.is_internal).toBe(true);

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_internal).toBe(true);
    expect(persisted.body).toBe(newCommentBody);
  });

  it("should throw 'NOT_ENOUGH_PERMISSION' when author without 'comment:delete:any' changes 'is_spam' and 'commentSpamModeration' is enabled", async () => {
    vi.mocked(labsService.isFeatureEnabled).mockResolvedValueOnce(true);

    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const { comment } = await generateComment(authUser.userId, post.postId);
    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
        is_spam: true,
      });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.body).toBe(comment.body);
    expect(persisted.is_spam).toBe(false);
  });

  const disabledSpamChangeCases: Array<{
    description: string;
    permissions: Array<components["schemas"]["Permission"]>;
  }> = [
    { description: "without 'comment:delete:any' permission", permissions: [] },
    {
      description: "with 'comment:delete:any' permission",
      permissions: ["comment:delete:any"],
    },
  ];

  it.each(disabledSpamChangeCases)(
    "should reject 'is_spam' changes when 'commentSpamModeration' is disabled $description",
    async ({ permissions }) => {
      vi.mocked(labsService.isFeatureEnabled).mockResolvedValueOnce(false);

      const { user: authUser } = await createUser();
      if (permissions.length > 0) {
        await createRoleWithPermissions(authUser.userId, permissions);
      }
      const post = await generatePost(
        {
          userId: authUser.userId,
        },
        true,
      );
      const { comment } = await generateComment(authUser.userId, post.postId);

      const res = await supertest(app)
        .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          body: faker.lorem.sentence(),
          is_spam: true,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        message: "Invalid request body",
        code: "VALIDATION_ERROR",
        errors: [
          {
            field: "is_spam",
            code: "LABS_DISABLED",
            message: error.api.labs.disabled,
          },
        ],
      });

      const persisted = await database("posts_comments")
        .where({ id: comment.id })
        .first();
      expect(persisted.body).toBe(comment.body);
      expect(persisted.is_spam).toBe(false);
      expect(persisted.is_edited).toBe(false);
    },
  );

  it.each([
    { description: "is omitted on a non-spam comment", stored: false },
    { description: "is omitted on a spam comment", stored: true },
    {
      description: "is unchanged on a non-spam comment",
      stored: false,
      is_spam: false,
    },
    {
      description: "is unchanged on a spam comment",
      stored: true,
      is_spam: true,
    },
  ])(
    "should update a comment when 'commentSpamModeration' is disabled and 'is_spam' $description",
    async ({ stored, is_spam }) => {
      const { user: authUser } = await createUser();
      const post = await generatePost(
        {
          userId: authUser.userId,
        },
        true,
      );
      const { comment } = await generateComment(authUser.userId, post.postId);
      await database("posts_comments")
        .where({ id: comment.id })
        .update({ is_spam: stored });
      const newCommentBody = faker.lorem.sentence();

      vi.mocked(labsService.isFeatureEnabled).mockResolvedValue(false);
      const res = await supertest(app)
        .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          body: newCommentBody,
          is_spam,
        });
      vi.mocked(labsService.isFeatureEnabled).mockResolvedValue(true);

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);
      expect(res.body.comment.body).toBe(newCommentBody);
      expect(res.body.comment.is_spam).toBe(stored);

      const persisted = await database("posts_comments")
        .where({ id: comment.id })
        .first();
      expect(persisted.body).toBe(newCommentBody);
      expect(persisted.is_spam).toBe(stored);
    },
  );

  it("should throw 'UNAUTHORIZED_NOT_AUTHOR' before rejecting 'is_spam' when 'commentSpamModeration' is disabled", async () => {
    const { user: author } = await createUser();
    const { user: anotherUser } = await createUser();
    const post = await generatePost({ userId: author.userId }, true);
    const { comment } = await generateComment(author.userId, post.postId);

    vi.mocked(labsService.isFeatureEnabled).mockResolvedValue(false);
    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${anotherUser.authToken}`)
      .send({
        body: faker.lorem.sentence(),
        is_spam: true,
      });
    vi.mocked(labsService.isFeatureEnabled).mockResolvedValue(true);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("UNAUTHORIZED_NOT_AUTHOR");
  });

  it("should update 'is_spam' when user has 'comment:delete:any' permission and 'commentSpamModeration' is enabled", async () => {
    vi.mocked(labsService.isFeatureEnabled).mockResolvedValueOnce(true);

    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, ["comment:delete:any"]);
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const { comment } = await generateComment(authUser.userId, post.postId);
    const newCommentBody = faker.lorem.sentence();

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        body: newCommentBody,
        is_spam: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.comment.body).toBe(newCommentBody);
    expect(res.body.comment.is_spam).toBe(true);

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.body).toBe(newCommentBody);
    expect(persisted.is_spam).toBe(true);
  });

  it("should mark another user's comment as spam when user has both 'comment:update:own' and 'comment:update:any' permissions", async () => {
    const { user: author } = await createUser();
    const { user: moderator } = await createUser();
    await createRoleWithPermissions(moderator.userId, [
      "comment:update:own",
      "comment:update:any",
      "comment:delete:any",
    ]);
    const post = await generatePost({ userId: author.userId }, true);
    const { comment } = await generateComment(author.userId, post.postId);

    const res = await supertest(app)
      .put(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${moderator.authToken}`)
      .send({
        body: comment.body,
        is_spam: true,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);
    expect(res.body.comment.is_spam).toBe(true);

    const persisted = await database("posts_comments")
      .where({ id: comment.id })
      .first();
    expect(persisted.is_spam).toBe(true);
  });
});

describe("DELETE /api/v1/posts/:post_id/comments/:comment_id", () => {
  beforeAll(() => {
    vi.spyOn(labsService, "isFeatureEnabled").mockResolvedValue(true);
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw 'INVALID_AUTH_HEADER'", async () => {
    const res = await supertest(app).delete(
      `/api/v1/posts/${uuidv4()}/comments/${uuidv4()}`,
    );

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw 'INVALID_TOKEN'", async () => {
    const res = await supertest(app)
      .delete(`/api/v1/posts/${uuidv4()}/comments/${uuidv4()}`)
      .set("Authorization", `Bearer fakeToken`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_TOKEN");
  });

  it("should throw 'POST_NOT_FOUND'", async () => {
    const { user: authUser } = await createUser();

    const res = await supertest(app)
      .delete(`/api/v1/posts/${uuidv4()}/comments/${uuidv4()}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("POST_NOT_FOUND");
  });

  it("should throw 'COMMENT_NOT_FOUND'", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );

    const res = await supertest(app)
      .delete(`/api/v1/posts/${post.postId}/comments/${uuidv4()}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("COMMENT_NOT_FOUND");
  });

  it("should throw error 'ACCESS_DENIED' when user lacks 'comment:delete' permission", async () => {
    const { user } = await createUser({
      isVerified: true,
    });
    const post = await generatePost({ userId: user.userId }, true);
    const { comment } = await generateComment(user.userId, post.postId);

    // Remove '@everyone' role to strip all permissions so authorize middleware blocks
    await removeRoleFromUserId(user.userId, {
      name: "@everyone",
      isSystem: true,
    });

    const response = await supertest(app)
      .delete(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("ACCESS_DENIED");
  });

  it("should throw 'NOT_ENOUGH_PERMISSION'", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const { comment } = await generateComment(authUser.userId, post.postId);
    const { user: anotherAuthUser } = await createUser();

    const res = await supertest(app)
      .delete(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${anotherAuthUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should be able to delete any comment", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );
    const { comment } = await generateComment(authUser.userId, post.postId);
    await createRoleWithPermissions(authUser.userId, ["comment:delete:any"]);

    const res = await supertest(app)
      .delete(`/api/v1/posts/${post.postId}/comments/${comment.id}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.status).toBe(204);
  });
});

describe("GET /api/v1/posts/:post_id/activity", () => {
  beforeAll(() => {
    vi.spyOn(labsService, "isFeatureEnabled").mockResolvedValue(true);
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw error 'POST_NOT_FOUND'", async () => {
    const { user: authUser } = await createUser();

    const res = await supertest(app)
      .get(`/api/v1/posts/${uuidv4()}/activity`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.body.code).toBe("POST_NOT_FOUND");
  });

  it("should return activity for posts without authentication", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );

    for (let i = 0; i < 5; i++) {
      await generateComment(authUser.userId, post.postId);
    }

    const res = await supertest(app).get(
      `/api/v1/posts/${post.postId}/activity`,
    );

    expect(res.body.activity.length).toEqual(5);
    for (let i = 0; i < 5; i++) {
      const { author } = res.body.activity[i];
      expect(author.userId).toBe(authUser.userId);
    }
  });

  it("should return activity for posts", async () => {
    const { user: authUser } = await createUser();
    const post = await generatePost(
      {
        userId: authUser.userId,
      },
      true,
    );

    for (let i = 0; i < 5; i++) {
      await generateComment(authUser.userId, post.postId);
    }

    const res = await supertest(app)
      .get(`/api/v1/posts/${post.postId}/activity`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.body.activity.length).toEqual(5);
    for (let i = 0; i < 5; i++) {
      const { author } = res.body.activity[i];
      expect(author.userId).toBe(authUser.userId);
    }
  });
});
