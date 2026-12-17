import { afterAll, beforeAll, expect, it, vi } from "vitest";
import supertest from "supertest";
import { faker } from "@faker-js/faker";
import { v4 as uuidv4 } from "uuid";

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

  it("should throw 'POST_NOT_FOUND' when post does not exists", async () => {
    const { user: authUser } = await createUser();

    const res = await supertest(app)
      .post(`/api/v1/posts/${uuidv4()}/comments`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("POST_NOT_FOUND");
  });

  const commentBodyMissingCases = [
    { description: "body is omitted", body: {} },
    { description: "body is null", body: { body: null } },
    { description: "body is an empty string", body: { body: "" } },
    { description: "body is a single space", body: { body: " " } },
    { description: "body is multiple spaces", body: { body: "   " } },
    { description: "body is a tab", body: { body: "\t" } },
    { description: "body is a newline", body: { body: "\n" } },
    { description: "body is mixed whitespace", body: { body: " \t\n " } },
  ];

  it.each(commentBodyMissingCases)(
    "should throw 'COMMENT_BODY_MISSING' when $description",
    async ({ body }) => {
      const { user: authUser } = await createUser();
      const post = await generatePost(
        {
          userId: authUser.userId,
        },
        true,
      );

      const res = await supertest(app)
        .post(`/api/v1/posts/${post.postId}/comments`)
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send(body);

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
      expect(res.body.errors[0].code).toBe("COMMENT_BODY_MISSING");
    },
  );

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

  interface CreateCommentBodyCase {
    description: string;
    permissions?: Parameters<typeof createRoleWithPermissions>[1];
    body: Record<string, unknown>;
    expected: {
      body: string;
      parent_id: string | null;
      is_internal: boolean;
      is_spam: boolean;
      is_edited: boolean;
    };
  }

  const commentBody = faker.lorem.sentence();
  const createCommentBodyCases: CreateCommentBodyCase[] = [
    {
      description: "only 'body' is provided",
      body: { body: commentBody },
      expected: {
        body: commentBody,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "'is_internal' is explicitly false",
      body: { body: commentBody, is_internal: false },
      expected: {
        body: commentBody,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "'is_internal' is true",
      permissions: ["comment:create_internal"],
      body: { body: commentBody, is_internal: true },
      expected: {
        body: commentBody,
        parent_id: null,
        is_internal: true,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "'is_spam' is explicitly false",
      body: { body: commentBody, is_spam: false },
      expected: {
        body: commentBody,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "'is_spam' is true (accepted but ignored on create)",
      body: { body: commentBody, is_spam: true },
      expected: {
        body: commentBody,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "'body' has leading and trailing whitespace",
      body: { body: `  ${commentBody}  ` },
      expected: {
        body: commentBody,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "'body' contains internal whitespace and newlines",
      body: { body: `  ${commentBody}\n\n${commentBody}  ` },
      expected: {
        body: `${commentBody}\n\n${commentBody}`,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "'body' contains unicode characters",
      body: { body: `${commentBody} — 日本語 🎉` },
      expected: {
        body: `${commentBody} — 日本語 🎉`,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
    {
      description: "unknown request body fields are provided",
      body: { body: commentBody, unknown_field: "ignored" },
      expected: {
        body: commentBody,
        parent_id: null,
        is_internal: false,
        is_spam: false,
        is_edited: false,
      },
    },
  ];

  it.each(createCommentBodyCases)(
    "should create a comment when $description",
    async ({ body, permissions, expected }) => {
      const { user: authUser } = await createUser();
      if (permissions) {
        await createRoleWithPermissions(authUser.userId, permissions);
      }
      const post = await generatePost(
        {
          userId: authUser.userId,
        },
        true,
      );

      const res = await supertest(app)
        .post(`/api/v1/posts/${post.postId}/comments`)
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send(body);

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(201);
      const { author, comment } = res.body.activity;

      // check author details
      expect(author.userId).toBe(authUser.userId);
      expect(author.username).toBe(authUser.username);

      // check comment details
      for (const [field, value] of Object.entries(expected)) {
        expect(comment[field]).toBe(value);
      }
    },
  );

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
