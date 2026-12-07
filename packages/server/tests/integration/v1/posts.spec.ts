import { describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { faker } from "@faker-js/faker";
import { v4 as uuid } from "uuid";
import xss from "xss";
import type { components } from "@logchimp/api-ts-types";

import app from "../../../src/app";
import * as cache from "../../../src/cache";
import { createUser } from "../../utils/seed/user";
import {
  board as generateBoard,
  comment as generateComment,
  post as generatePost,
  roadmap as generateRoadmap,
  vote as assignVote,
} from "../../utils/generators";
import { createRoleWithPermissions } from "../../utils/createRoleWithPermissions";
import { itEE } from "../../utils/skipEE";
import { removeRoleFromUserId } from "../../utils/roles";
import { createToken } from "../../../src/services/token.service";
import logger from "../../../src/utils/logger";

/**
 * Malicious/HTML-injection payloads used to verify that the post `title` and
 * `contentMarkdown` are sanitised via `xss()` before being persisted.
 *
 * Every one of these stays <= POST_TITLE_MAX_LENGTH once sanitised, so they can
 * be used for the `title` field without triggering the truncation logic.
 */
const htmlPayloads = [
  // Script tags
  `<script>alert('XSS')</script>`,
  `"><script>alert('XSS')</script>`,
  `'><img src=x onerror=alert('XSS')>`,
  `<!--<script>alert('XSS')</script>-->`,

  // Event handler attributes
  `<img src=x onerror=alert('XSS')>`,
  `<svg onload=alert('XSS')>`,
  `<body onload=alert('XSS')>`,
  `<input onfocus=alert('XSS') autofocus>`,
  `<marquee onstart=alert('XSS')>x</marquee>`,
  `<details open ontoggle=alert('XSS')>`,
  `<video><source onerror=alert('XSS')>`,

  // javascript: protocol in attributes
  `<a href="javascript:alert('XSS')">click</a>`,
  `<iframe src="javascript:alert('XSS')"></iframe>`,
  `<object data="javascript:alert('XSS')"></object>`,
  `<embed src="javascript:alert('XSS')">`,
  `<form action="javascript:alert('XSS')"><input type=submit>`,
  `<table background="javascript:alert('XSS')">`,

  // CSS based injection
  `<div style="background:url(javascript:alert('XSS'))">x</div>`,
  `<style>@import 'javascript:alert(1)';</style>`,

  // Bare javascript: string (kept as plain text, but must never execute)
  `javascript:alert('XSS')`,
];

/**
 * Longer polyglot payloads that have no upper bound issue for `contentMarkdown`
 * (which is not length limited).
 */
const contentPayloads = [
  ...htmlPayloads,
  `javascript:/*--></title></style></textarea></script></xmp><svg/onload='+/"/+/onmouseover=1/+/[*/[]/+alert(1)//'>`,
  `'"--></style></script><script>alert(String.fromCharCode(88,83,83))</script>`,
];

// Get posts with filters
describe("POST /api/v1/posts/get", () => {
  it.skip("should return empty posts array when no posts exist", async () => {
    const response = await supertest(app).post("/api/v1/posts/get").send({
      boardId: [],
      userId: "",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    expect(Array.isArray(response.body.posts)).toBeTruthy();
    expect(response.body.posts).toHaveLength(0);
  });

  describe.skip("CE: Offset pagination", () => {
    it("should not include posts with boards", async () => {
      const boardA = await generateBoard({}, true);
      const boardB = await generateBoard({}, true);
      const roadmap = await generateRoadmap({}, true);
      const { user: authUser } = await createUser();

      const post1 = await generatePost(
        {
          userId: authUser.userId,
          boardId: boardA.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );
      const postA2 = await generatePost(
        {
          userId: authUser.userId,
          boardId: boardA.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );
      await generatePost(
        {
          userId: authUser.userId,
          boardId: boardB.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );

      const response = await supertest(app)
        .post("/api/v1/posts/get")
        .send({
          boardId: [boardA.boardId],
          userId: "",
          limit: "10",
          page: "1",
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);

      const posts = response.body.posts;
      expect(Array.isArray(posts)).toBeTruthy();
      expect(posts.length).toBeGreaterThanOrEqual(2);

      posts.forEach((p: components["schemas"]["Post"]) => {
        expect(p.board).toBeNull();
        expect(p.roadmap).toBeNull();
        expect(Array.isArray(p.voters.votes)).toBeTruthy();
      });

      const slugs = posts.map((p: components["schemas"]["Post"]) => p.slug);
      expect(slugs).toEqual(expect.arrayContaining([post1.slug, postA2.slug]));
    });
  });

  describe("Search by title", () => {
    const zeroSearchResultsArr = [
      "POST_NOT_FOUND",
      "undefined",
      "null",
      "456575634",
      "post name with spaces",
      "post+with+plus",
      "post#with#hash",
      "a@@@@@@@@",
      "*&^(*&$%&*^&%&^%*",
    ];

    itEE.each(zeroSearchResultsArr)(
      `should return 0 search results for '%s' posts`,
      async (name) => {
        const response = await supertest(app)
          .post(`/api/v1/posts/get`)
          .send({
            query: `${name}-${faker.string.alphanumeric(8)}`,
          });

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(200);
        expect(response.body.posts).toHaveLength(0);
      },
    );

    const searchCases = [
      { title: "emoji post 🚀", searchTerm: "🚀" },
      { title: "unicode बोर्ड", searchTerm: "बोर्ड" },
      { title: "post with spaces", searchTerm: "with spaces" },
      { title: "post+with+plus", searchTerm: "+" },
      { title: "post#with#hash", searchTerm: "#" },
      { title: "Hello World!!!", searchTerm: "!" },
      { title: "a@@@@@@@@", searchTerm: "a@@" },
      { title: "completion 100% ready", searchTerm: "100%" },
      { title: "percentage", searchTerm: "%" },
      { title: "post_with_underscore", searchTerm: "_" },
      { title: "post\\with\\backslash", searchTerm: "\\" },
      { title: "Mixed Case Search", searchTerm: "mIxEd cAsE" },
    ];

    itEE.each(searchCases)(
      "should find post named $title when searching for $searchTerm",
      async ({ title, searchTerm }) => {
        const unique = faker.string.alphanumeric(10);

        const { user: authUser } = await createUser();

        const post = await generatePost(
          {
            title: `${title} ${searchTerm}${unique}`,
            userId: authUser.userId,
          },
          true,
        );
        const nonMatchingPost = await generatePost(
          { title: `unrelated ${unique}`, userId: authUser.userId },
          true,
        );

        const response = await supertest(app)
          .post(`/api/v1/posts/get`)
          .send({
            query: `${searchTerm}${unique}`,
          });

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(200);

        const posts = response.body.posts;
        expect(posts.length).toBe(1);
        expect(
          posts.map((p: components["schemas"]["Post"]) => p.postId),
        ).not.toContain(nonMatchingPost.postId);

        expect(posts).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              postId: post.postId,
              title: post.title,
            }),
          ]),
        );

        expect(response.body.total_count).toBe(1);
        expect(response.body.total_pages).toBe(1);
        expect(response.body.page_info.count).toBe(1);
        expect(response.body.page_info.has_next_page).toBe(false);
      },
    );
  });
});

// Create new posts
describe("POST /api/v1/posts", () => {
  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).post("/api/v1/posts");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT' when auth header is malformed", async () => {
    const { user: authUser } = await createUser({ isVerified: true });

    const res = await supertest(app)
      .post("/api/v1/posts")
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  it("should throw error not having 'post:create' permission", async () => {
    const { user: authUser } = await createUser({
      isVerified: true,
    });

    // Create dummy role, otherwise 0 permissions will throw ACCESS_DENIED
    await createRoleWithPermissions(authUser.userId, ["role:unassign"], {
      roleName: "Role destroyer",
    });
    await removeRoleFromUserId(authUser.userId, {
      name: "@everyone",
      isSystem: true,
    });

    const response = await supertest(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should create a post without title", async () => {
    const { user: authUser } = await createUser({
      isVerified: true,
    });
    await createRoleWithPermissions(authUser.userId, ["post:create"], {
      roleName: "Post Creator",
    });

    const response = await supertest(app)
      .post(`/api/v1/posts/`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        contentMarkdown: faker.food.description,
        userId: authUser.userId,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);
    const postResponse = response.body.post;
    expect(postResponse.title).toBe("new idea");
  });

  it("should create a post without a board", async () => {
    const { user: authUser } = await createUser({
      isVerified: true,
    });
    const title = faker.food.dish();
    await createRoleWithPermissions(authUser.userId, ["post:create"], {
      roleName: "Post Creator",
    });

    const response = await supertest(app)
      .post(`/api/v1/posts/`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        title,
        contentMarkdown: faker.food.description,
        userId: authUser.userId,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);
    const postResponse = response.body.post;
    expect(postResponse.title).toBe(title);
    expect(postResponse.boardId).toBeNull();
  });

  it("should create a post with '@everyone' role", async () => {
    const { user: authUser } = await createUser({
      isVerified: true,
    });

    const title = faker.food.dish();
    const contentMarkdown = faker.food.description();
    const response = await supertest(app)
      .post(`/api/v1/posts/`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        title,
        contentMarkdown,
        userId: authUser.userId,
      });

    expect(response.status).toBe(201);
    expect(response.body.code).toBeUndefined();

    const post = response.body.post;
    expect(post.title).toBe(title);
    expect(post.contentMarkdown).toBe(contentMarkdown);
    expect(post.userId).toBe(authUser.userId);
  });

  it("should automatically truncate the post title length", async () => {
    const { user: authUser } = await createUser({
      isVerified: true,
    });

    const str = Array.from({ length: 105 })
      .map((_, i) => String.fromCharCode(97 + (i % 26)))
      .join("");

    const response = await supertest(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        title: str,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);

    const postResponse = response.body.post;
    const chunks = str.match(/.{1,97}/g) || [];

    expect(postResponse.title).toBe(`${chunks[0]}...`);
    expect(postResponse.title.length).toBe(100);
    expect(postResponse.contentMarkdown).toBe(`...${chunks[1]}`);
  });

  it("should automatically truncate post title, with contentMarkdown", async () => {
    const { user: authUser } = await createUser({
      isVerified: true,
    });

    const str = Array.from({ length: 105 })
      .map((_, i) => String.fromCharCode(97 + (i % 26)))
      .join("");
    const contentMarkdown = "This is a test description";

    const response = await supertest(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        title: str,
        contentMarkdown,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);

    const postResponse = response.body.post;
    const chunks = str.match(/.{1,97}/g) || [];

    expect(postResponse.title).toBe(`${chunks[0]}...`);
    expect(postResponse.title.length).toBe(100);
    expect(postResponse.contentMarkdown).toBe(
      `...${chunks[1]}\n\n${contentMarkdown}`,
    );
  });

  htmlPayloads.map((payload, index) =>
    it(`should sanitise post title #${index + 1}: '${payload}'`, async () => {
      const { user: authUser } = await createUser({ isVerified: true });

      const response = await supertest(app)
        .post("/api/v1/posts")
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          title: payload,
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(201);

      const post = response.body.post as components["schemas"]["Post"];
      // controller runs: xss(rawTitle) || "new idea"
      expect(post.title).toBe(xss(payload.trim()) || "new idea");
      // sanitised output must never contain an executable script tag
      expect(post.title).not.toMatch(/<script/i);
      // slug is derived from the sanitised title, so it must stay clean too
      expect(post.slug).not.toMatch(/<|>/);
    }),
  );

  contentPayloads.map((payload, index) =>
    it(`should sanitise post content #${index + 1}: '${payload.substring(0, 60)}${payload.length > 60 ? "..." : ""}'`, async () => {
      const { user: authUser } = await createUser({ isVerified: true });

      const response = await supertest(app)
        .post("/api/v1/posts")
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          title: "Safe title",
          contentMarkdown: payload,
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(201);

      const post = response.body.post as components["schemas"]["Post"];
      expect(post.title).toBe("Safe title");
      expect(post.contentMarkdown).toBe(xss(payload.trim()) || null);
      if (post.contentMarkdown) {
        expect(post.contentMarkdown).not.toMatch(/<script/i);
      }
    }),
  );
});

describe("PATCH /api/v1/posts", () => {
  it('should throw error "INVALID_AUTH_HEADER" when auth is missing', async () => {
    const res = await supertest(app).patch("/api/v1/posts");
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT' when auth header is malformed", async () => {
    const { user } = await createUser({ isVerified: true });

    const res = await supertest(app)
      .patch("/api/v1/posts")
      .set("Authorization", `Beare${user.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  describe("Validation Errors", () => {
    const testCases = [
      {
        testName: "POST_TITLE_MISSING for missing 'title'",
        omitField: "title",
        expectedError: {
          message: "Post title missing",
          code: "POST_TITLE_MISSING",
        },
        expectedStatus: 400,
      },
      {
        testName: "POST_TITLE_MISSING for title=''",
        omitField: null,
        overrideFields: { title: "" },
        expectedError: {
          message: "Post title missing",
          code: "POST_TITLE_MISSING",
        },
        expectedStatus: 400,
      },
      {
        testName: "POST_TITLE_MISSING for title='            '",
        omitField: null,
        overrideFields: { title: "            " },
        expectedError: {
          message: "Post title missing",
          code: "POST_TITLE_MISSING",
        },
        expectedStatus: 400,
      },
    ];

    it.each(testCases)(
      "should throw error $testName",
      async ({ omitField, overrideFields, expectedError, expectedStatus }) => {
        const board = await generateBoard({}, true);
        const roadmap = await generateRoadmap({}, true);
        const { user: author } = await createUser({ isVerified: true });
        const post = await generatePost(
          {
            userId: author.userId,
            boardId: board.boardId,
            roadmapId: roadmap.id,
          },
          true,
        );

        // Build the request body
        const requestBody: components["schemas"]["UpdatePostEERequestBody"] = {
          id: post.postId,
          title: post.title,
          slugId: post.slugId,
          boardId: board.boardId,
          roadmapId: roadmap.id,
          contentMarkdown: post.contentMarkdown,
        };

        // Omit field if specified
        if (Array.isArray(omitField)) {
          omitField.forEach((field) => {
            requestBody[field] = undefined;
          });
        } else if (omitField) {
          requestBody[omitField] = undefined;
        }

        // Override fields if specified
        if (overrideFields) {
          Object.assign(requestBody, overrideFields);
        }

        const response = await supertest(app)
          .patch("/api/v1/posts")
          .set("Authorization", `Bearer ${author.authToken}`)
          .send(requestBody);

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(expectedStatus);
        expect(response.body.code).toBe("VALIDATION_ERROR");
        expect(response.body.message).toBe("Invalid body parameters");
        expect(response.body.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              ...(expectedError.message && {
                message: expectedError.message,
              }),
              code: expectedError.code,
            }),
          ]),
        );
      },
    );
  });

  it('should throw error "NOT_ENOUGH_PERMISSION" when not author and without permission', async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user: author } = await createUser({ isVerified: true });
    const { user: stranger } = await createUser({ isVerified: true });

    const post = await generatePost(
      {
        userId: author.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    const res = await supertest(app)
      .patch("/api/v1/posts")
      .set("Authorization", `Bearer ${stranger.authToken}`)
      .send({
        id: post.postId,
        title: "Unauthorized update attempt",
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should allow the author to update their own post without explicit permission", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user: author } = await createUser({ isVerified: true });

    const post = await generatePost(
      {
        userId: author.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    const newTitle = `${post.title} Updated!`; // include punctuation to test slug cleaning
    const newMarkdown = "Updated content";

    const res = await supertest(app)
      .patch("/api/v1/posts")
      .set("Authorization", `Bearer ${author.authToken}`)
      .send({
        id: post.postId,
        title: newTitle,
        contentMarkdown: newMarkdown,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);
    const updated = res.body.post as components["schemas"]["Post"];
    expect(updated.title).toBe(newTitle);
    expect(updated.contentMarkdown).toBe(newMarkdown);

    // slug should be regenerated: alphanumeric/space only, lowercased, spaces to dashes, with original slugId suffix
    // Extract slugId from old slug (suffix after last dash segment that is not part of words is included in original slug)
    const oldSlug = post.slug;
    const slugSuffix = oldSlug.split("-").slice(-1)[0];
    expect(updated.slug.endsWith(`-${slugSuffix}`)).toBe(true);
  });

  it("should allow a user with 'post:update' permission to update someone else's post", async () => {
    const board = await generateBoard({}, true);
    const roadmapA = await generateRoadmap({}, true);
    const roadmapB = await generateRoadmap({}, true);
    const { user: author } = await createUser({ isVerified: true });
    const { user: moderator } = await createUser({ isVerified: true });

    await createRoleWithPermissions(moderator.userId, ["post:update"], {
      roleName: "Moderator",
    });

    const post = await generatePost(
      {
        userId: author.userId,
        boardId: board.boardId,
        roadmapId: roadmapA.id,
      },
      true,
    );

    const newTitle = `Moderator changed ${faker.word.words(2)}`;

    const res = await supertest(app)
      .patch("/api/v1/posts")
      .set("Authorization", `Bearer ${moderator.authToken}`)
      .send({
        id: post.postId,
        title: newTitle,
        roadmapId: roadmapB.id,
      });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);
    const updated = res.body.post as components["schemas"]["Post"];

    expect(updated.title).toBe(newTitle);
    // roadmap may appear as relation or field; ensure either roadmaps relation id or field reflects change
    if ((updated as any).roadmap?.id) {
      expect((updated as any).roadmap.id).toBe(roadmapB.id);
    } else if ((updated as any).roadmapId) {
      expect((updated as any).roadmapId).toBe(roadmapB.id);
    }

    // ensure slug suffix is consistent with original
    const oldSlug = post.slug;
    const slugSuffix = oldSlug.split("-").slice(-1)[0];
    expect(updated.slug.endsWith(`-${slugSuffix}`)).toBe(true);
  });

  htmlPayloads.map((payload, index) =>
    it(`should sanitise post title #${index + 1}: '${payload}'`, async () => {
      const board = await generateBoard({}, true);
      const roadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });
      const post = await generatePost(
        {
          userId: author.userId,
          boardId: board.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );

      const response = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: payload,
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);

      const updated = response.body.post as components["schemas"]["Post"];
      expect(updated.title).toBe(xss(payload.trim()));
      expect(updated.title).not.toMatch(/<script/i);
      expect(updated.slug).not.toMatch(/<|>/);
    }),
  );

  contentPayloads.map((payload, index) =>
    it(`should sanitise post content #${index + 1}: '${payload.substring(0, 60)}${payload.length > 60 ? "..." : ""}'`, async () => {
      const board = await generateBoard({}, true);
      const roadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });
      const post = await generatePost(
        {
          userId: author.userId,
          boardId: board.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );

      const response = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: "Safe title",
          contentMarkdown: payload,
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);

      const updated = response.body.post as components["schemas"]["Post"];
      expect(updated.title).toBe("Safe title");
      // controller runs: xss(rawContentMarkdown) || null
      expect(updated.contentMarkdown).toBe(xss(payload.trim()) || null);
      if (updated.contentMarkdown) {
        expect(updated.contentMarkdown).not.toMatch(/<script/i);
      }
    }),
  );
});

describe("DELETE /api/v1/posts", () => {
  it('should throw error "INVALID_AUTH_HEADER" when auth is missing', async () => {
    const res = await supertest(app).delete("/api/v1/posts");

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT' when auth header is malformed", async () => {
    const { user: authUser } = await createUser({ isVerified: true });

    const res = await supertest(app)
      .delete("/api/v1/posts")
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  [uuid(), undefined, null].map((value) =>
    it(`should return 404 'POST_NOT_FOUND' for "${value}" value`, async () => {
      const { user: authUser } = await createUser({ isVerified: true });
      // Grant permission so we get to postExists and its 404, not blocked by controller's 403
      await createRoleWithPermissions(authUser.userId, ["post:destroy"], {
        roleName: "Post Destroyer",
      });

      const res = await supertest(app)
        .delete("/api/v1/posts")
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({ id: value });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("POST_NOT_FOUND");
    }),
  );

  it("should throw error 'NOT_ENOUGH_PERMISSION' when user lacks 'post:destroy' permission (even if author)", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user: author } = await createUser({ isVerified: true });

    const post = await generatePost(
      {
        userId: author.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    const res = await supertest(app)
      .delete("/api/v1/posts")
      .set("Authorization", `Bearer ${author.authToken}`)
      .send({ id: post.postId });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should delete the post when user has 'post:destroy' permission and make it unretrievable by slug", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user: moderator } = await createUser({ isVerified: true });

    await createRoleWithPermissions(moderator.userId, ["post:destroy"], {
      roleName: "Moderator",
    });

    const post = await generatePost(
      {
        userId: moderator.userId, // author can be moderator or anyone; permission is what matters
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    const del = await supertest(app)
      .delete("/api/v1/posts")
      .set("Authorization", `Bearer ${moderator.authToken}`)
      .send({ id: post.postId });

    expect(del.status).toBe(204);
    expect(del.body.code).toBeUndefined();

    // Verify it's gone by slug lookup
    const fetchAfter = await supertest(app).post("/api/v1/posts/slug").send({
      slug: post.slug,
      userId: "",
    });

    expect(fetchAfter.headers["content-type"]).toContain("application/json");
    expect(fetchAfter.status).toBe(404);
    expect(fetchAfter.body.code).toBe("POST_NOT_FOUND");
  });

  it.skipIf(!cache.isActive)(
    "should invalidate the board cache after deleting a post",
    async () => {
      const board = await generateBoard({}, true);
      const { user: moderator } = await createUser({ isVerified: true });

      await createRoleWithPermissions(moderator.userId, ["post:destroy"], {
        roleName: "Moderator",
      });

      const post = await generatePost(
        {
          userId: moderator.userId,
          boardId: board.boardId,
        },
        true,
      );

      const cacheKey = `board:private:${board.boardId}`;
      await cache.valkey.set(
        cacheKey,
        JSON.stringify({ boardId: board.boardId, post_count: 1 }),
      );

      const del = await supertest(app)
        .delete("/api/v1/posts")
        .set("Authorization", `Bearer ${moderator.authToken}`)
        .send({ id: post.postId });

      expect(del.status).toBe(204);
      expect(await cache.valkey.get(cacheKey)).toBeNull();
    },
  );

  it.skipIf(!cache.isActive)(
    "should keep the board cache when deleting a post fails",
    async () => {
      const board = await generateBoard({}, true);
      const { user: moderator } = await createUser({ isVerified: true });

      await createRoleWithPermissions(moderator.userId, ["post:destroy"], {
        roleName: "Moderator",
      });

      const post = await generatePost(
        {
          userId: moderator.userId,
          boardId: board.boardId,
        },
        true,
      );

      // `posts_activity.post_id` has no `ON DELETE` action, so deleting a post
      // that has activity fails at the database level.
      await generateComment(moderator.userId, post.postId);

      const cacheKey = `board:private:${board.boardId}`;
      await cache.valkey.set(
        cacheKey,
        JSON.stringify({ boardId: board.boardId, post_count: 1 }),
      );

      const del = await supertest(app)
        .delete("/api/v1/posts")
        .set("Authorization", `Bearer ${moderator.authToken}`)
        .send({ id: post.postId });

      expect(del.status).toBe(500);
      expect(del.body.code).toBe("SERVER_ERROR");
      expect(await cache.valkey.get(cacheKey)).not.toBeNull();

      await cache.valkey.del(cacheKey);
    },
  );
});

// Get post by slug
describe("POST /api/v1/posts/slug", () => {
  ["dolores-ipsa-mKTAvagnq3xaZYaag2pU", uuid(), undefined, null].map((value) =>
    it(`should throw error "POST_NOT_FOUND" for "${value}" value`, async () => {
      const response = await supertest(app).post("/api/v1/posts/slug").send({
        slug: value,
        // only slug is required to get a post
        userId: "",
      });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(404);
      expect(response.body.code).toBe("POST_NOT_FOUND");
    }),
  );

  it("should get post with matching slug", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user: authUser } = await createUser({
      isVerified: true,
    });
    const post = await generatePost(
      {
        userId: authUser.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    const response = await supertest(app).post("/api/v1/posts/slug").send({
      slug: post.slug,
      // only slug is required to get a post
      userId: "",
    });

    const body = response.body.post;

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(body.slug).toBe(post.slug);
    expect(body.board.boardId).toBe(board.boardId);
    expect(body.roadmap.id).toBe(roadmap.id);
    expect(body.author.userId).toBe(authUser.userId);
  });

  it("should get posts with authToken have 'viewerVote' property", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user } = await createUser({ isVerified: true });

    const p1 = await generatePost(
      {
        userId: user.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    await assignVote(user.userId, p1.postId);

    const res = await supertest(app)
      .post("/api/v1/posts/slug")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({ slug: p1.slug });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);

    const post = res.body.post as components["schemas"]["Post"];
    expect(post.voters).toBeDefined();
    expect(post.voters.viewerVote).toBeDefined();
    expect(post.voters.viewerVote.userId).toBe(user.userId);
    expect(post.voters.viewerVote.postId).toBe(p1.postId);
  });

  it("should get posts without authToken not have 'viewerVote' property", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user } = await createUser({ isVerified: true });

    const p1 = await generatePost(
      {
        userId: user.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    await assignVote(user.userId, p1.postId);

    const res = await supertest(app)
      .post("/api/v1/posts/slug")
      .send({ slug: p1.slug });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);

    const post = res.body.post as components["schemas"]["Post"];
    expect(post.voters.viewerVote).toBeUndefined();
  });

  it("should ignore a token carrying a 'type' claim", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user } = await createUser({ isVerified: true });

    const p1 = await generatePost(
      {
        userId: user.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    await assignVote(user.userId, p1.postId);

    // Password reset / email verification tokens share the session secret
    const token = createToken(
      { userId: user.userId, email: user.email, type: "resetPassword" },
      { expiresIn: "2h" },
    );

    const res = await supertest(app)
      .post("/api/v1/posts/slug")
      .set("Authorization", `Bearer ${token}`)
      .send({ slug: p1.slug });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);

    const post = res.body.post as components["schemas"]["Post"];
    expect(post.voters.viewerVote).toBeUndefined();
  });

  it("should not look up a user for a valid token without 'userId'", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user } = await createUser({ isVerified: true });

    const p1 = await generatePost(
      {
        userId: user.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    const token = createToken({ email: user.email }, { expiresIn: "1h" });
    const loggerErrorSpy = vi.spyOn(logger, "error");

    try {
      const res = await supertest(app)
        .post("/api/v1/posts/slug")
        .set("Authorization", `Bearer ${token}`)
        .send({ slug: p1.slug });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);

      const post = res.body.post as components["schemas"]["Post"];
      expect(post.voters.viewerVote).toBeUndefined();
      // The response is the same before/after the fix: reaching
      // `getUserInfoWithRoles(undefined)` is only observable through the
      // swallowed query error that gets logged
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    } finally {
      loggerErrorSpy.mockRestore();
    }
  });
});
