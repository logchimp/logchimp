import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { components } from "@logchimp/api-ts-types";
import supertest from "supertest";
import { faker } from "@faker-js/faker";

import app from "../../../utils/app";
import * as cache from "../../../../../src/cache";
import { createUser } from "../../../../utils/seed/user";
import {
  board as generateBoard,
  post as generatePost,
  comment as generateComment,
  roadmap as generateRoadmap,
  vote as assignVote,
} from "../../../../utils/generators";
import { createRoleWithPermissions } from "../../../../utils/createRoleWithPermissions";
import { GET_POSTS_FILTER_COUNT } from "../../../../../src/constants";
import { createToken } from "../../../../../src/services/token.service";
import logger from "../../../../../src/utils/logger";
import database from "../../../../../src/database";
import error from "../../../../../src/errorResponse.json";
import { licenseService } from "../../../../../src/ee/do-not-remove/services/LicenseService";
import { ENTERPRISE_LICENSE } from "../../../utils";

// Get posts with filters
describe("POST /api/v1/posts/get", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should order posts in ASC order when specified", async () => {
    const board = await generateBoard({}, true);
    const roadmap = await generateRoadmap({}, true);
    const { user: authUser } = await createUser({ isVerified: true });

    // Create posts sequentially so createdAt increases
    const post1 = await generatePost(
      {
        userId: authUser.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );
    const post2 = await generatePost(
      {
        userId: authUser.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );
    const post3 = await generatePost(
      {
        userId: authUser.userId,
        boardId: board.boardId,
        roadmapId: roadmap.id,
      },
      true,
    );

    const asc = await supertest(app)
      .post("/api/v1/posts/get")
      .send({ boardId: [board.boardId], userId: "", limit: "10", page: "1" })
      .query({ created: "ASC" });

    expect(asc.headers["content-type"]).toContain("application/json");
    expect(asc.status).toBe(200);

    const ascSlugs = asc.body.posts.map(
      (p: components["schemas"]["Post"]) => p.slug,
    );
    // In ASC, the earliest created should appear before later ones
    const idxA = ascSlugs.indexOf(post1.slug);
    const idxB = ascSlugs.indexOf(post2.slug);
    const idxC = ascSlugs.indexOf(post3.slug);

    expect(idxA).toBeLessThan(idxB);
    expect(idxB).toBeLessThan(idxC);

    if (cache.isActive) {
      // should cache the boardA by ID
      const boardCacheStr = await cache.valkey.get(
        `board:public:${board.boardId}`,
      );
      const boardCache = JSON.parse(
        boardCacheStr,
      ) satisfies components["schemas"]["BoardItem"];
      expect(board).toMatchObject(boardCache);
    }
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

    // Seed a vote by the requesting user so viewerVote should be present
    await assignVote(user.userId, p1.postId);

    const res = await supertest(app)
      .post("/api/v1/posts/get")
      .set("Authorization", `Bearer ${user.authToken}`)
      .send({ boardId: [board.boardId] });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);

    const found = res.body.posts.find(
      (p: components["schemas"]["Post"]) => p.slug === p1.slug,
    );
    expect(found).toBeDefined();
    expect(found.voters).toBeDefined();
    expect(found.voters.viewerVote).toBeDefined();
    expect(found.voters.viewerVote.userId).toBe(user.userId);
    expect(found.voters.viewerVote.postId).toBe(p1.postId);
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

    // User votes on the post, but we will fetch without Authorization
    await assignVote(user.userId, p1.postId);

    const res = await supertest(app)
      .post("/api/v1/posts/get")
      .send({ boardId: [board.boardId] });

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.status).toBe(200);

    const found = res.body.posts.find(
      (p: components["schemas"]["Post"]) => p.slug === p1.slug,
    );
    expect(found).toBeDefined();
    expect(found.voters).toBeDefined();
    expect(found.voters.viewerVote).toBeUndefined();
  });

  describe("Offset pagination", () => {
    // This test was copied from ce/posts.spec.ts where boards and roadmap will be null/undefined
    // skipping this test for now, need to update it.
    it.skip("should not include posts with boards", async () => {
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

    it("should use default page=1 and default limit when no filters are provided", async () => {
      const { user: authUser } = await createUser({ isVerified: true });
      const board = await generateBoard({}, true);
      const roadmap = await generateRoadmap({}, true);

      // Create 12 posts to exceed typical default [GET_POSTS_FILTER_COUNT]
      const createdSlugs: string[] = [];
      for (let i = 0; i < 12; i++) {
        const p = await generatePost(
          {
            userId: authUser.userId,
            boardId: board.boardId,
            roadmapId: roadmap.id,
          },
          true,
        );
        createdSlugs.push(p.slug);
      }

      // Call with no filters and no pagination params
      const resDefault = await supertest(app).post("/api/v1/posts/get");
      expect(resDefault.headers["content-type"]).toContain("application/json");
      expect(resDefault.status).toBe(200);

      // Default page should be 1 => should return the newest posts first (DESC is default)
      const slugsDefault: string[] = resDefault.body.posts.map(
        (p: components["schemas"]["Post"]) => p.slug,
      );
      expect(Array.isArray(resDefault.body.posts)).toBeTruthy();
      expect(resDefault.body.posts.length).toBeGreaterThan(0);

      // Verify DESC: last created slug should appear at or before index of earlier ones
      const last = createdSlugs[createdSlugs.length - 1];
      const first = createdSlugs[0];
      const idxLast = slugsDefault.indexOf(last);
      const idxFirst = slugsDefault.indexOf(first);
      if (idxLast !== -1 && idxFirst !== -1) {
        expect(idxLast).toBeLessThan(idxFirst);
      }

      // Now request page 2 explicitly to ensure default was page 1
      const resPage2 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ page: "2" });
      expect(resPage2.headers["content-type"]).toContain("application/json");
      expect(resPage2.status).toBe(200);

      // There should be minimal overlap between default page (1) and page 2 when many posts exist
      const setDefault = new Set(slugsDefault);
      const slugsPage2 = resPage2.body.posts.map(
        (p: components["schemas"]["Post"]) => p.slug,
      );
      const intersection = slugsPage2.filter((s: string) => setDefault.has(s));
      expect(intersection.length).toBeLessThan(slugsPage2.length);
    });

    it("should coerce page=0 and page=-1 to page=1", async () => {
      const page0 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ page: "0" });

      const pageNeg1 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ page: "-1" });

      const page1 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ page: "1" });

      expect(page0.status).toBe(200);
      expect(pageNeg1.status).toBe(200);
      expect(page1.status).toBe(200);

      const ids0 = page0.body.posts.map(
        (p: components["schemas"]["Post"]) => p.postId,
      );
      const idsNeg1 = pageNeg1.body.posts.map(
        (p: components["schemas"]["Post"]) => p.postId,
      );
      const ids1 = page1.body.posts.map(
        (p: components["schemas"]["Post"]) => p.postId,
      );

      expect(ids0).toEqual(ids1);
      expect(idsNeg1).toEqual(ids1);
      expect(ids1).toEqual(ids1);
    });

    it("should filter posts by boardId list", async () => {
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

      // All returned posts should belong to boardA
      posts.forEach((p: components["schemas"]["Post"]) => {
        expect(p.board.boardId).toBe(boardA.boardId);
        expect(p.board).toBeDefined();
        expect(p.roadmap).toBeDefined();
        expect(Array.isArray(p.voters.votes)).toBeTruthy();
      });

      const slugs = posts.map((p: components["schemas"]["Post"]) => p.slug);
      expect(slugs).toEqual(expect.arrayContaining([post1.slug, postA2.slug]));

      if (cache.isActive) {
        // should cache the boardA by ID
        const boardACacheStr = await cache.valkey.get(
          `board:public:${boardA.boardId}`,
        );
        const boardACache = JSON.parse(
          boardACacheStr,
        ) satisfies components["schemas"]["BoardItem"];
        expect(boardA).toMatchObject(boardACache);

        // should not have boardB cached
        const boardBCache = await cache.valkey.get(
          `board:public:${boardB.boardId}`,
        );
        expect(boardBCache).toBeNull();
      }
    });

    it("should filter posts by roadmapId", async () => {
      const board = await generateBoard({}, true);
      const roadmapA = await generateRoadmap({}, true);
      const roadmapB = await generateRoadmap({}, true);
      const { user: authUser } = await createUser({ isVerified: true });

      const postR1 = await generatePost(
        {
          userId: authUser.userId,
          boardId: board.boardId,
          roadmapId: roadmapA.id,
        },
        true,
      );
      await generatePost(
        {
          userId: authUser.userId,
          boardId: board.boardId,
          roadmapId: roadmapB.id,
        },
        true,
      );

      const response = await supertest(app).post("/api/v1/posts/get").send({
        roadmapId: roadmapA.id,
        userId: "",
        limit: "10",
        page: "1",
      });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);

      const posts = response.body.posts;
      expect(posts.length).toBeGreaterThanOrEqual(1);
      posts.forEach((p: components["schemas"]["Post"]) => {
        expect(p.roadmap.id).toBe(roadmapA.id);
      });
      expect(posts.map((p: components["schemas"]["Post"]) => p.slug)).toEqual(
        expect.arrayContaining([postR1.slug]),
      );
    });

    it("should paginate results with limit=2 and page", async () => {
      const board = await generateBoard({}, true);
      const roadmap = await generateRoadmap({}, true);
      const { user: authUser } = await createUser({ isVerified: true });

      // Create 3 posts
      const post1 = await generatePost(
        {
          userId: authUser.userId,
          boardId: board.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );
      const post2 = await generatePost(
        {
          userId: authUser.userId,
          boardId: board.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );
      const post3 = await generatePost(
        {
          userId: authUser.userId,
          boardId: board.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );

      const page0 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId], userId: "", limit: "2", page: "1" });
      const page1 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId], userId: "", limit: "2", page: "2" });

      expect(page0.status).toBe(200);
      expect(page1.status).toBe(200);

      expect(page0.headers["content-type"]).toContain("application/json");
      expect(page1.headers["content-type"]).toContain("application/json");

      expect(page0.body.posts.length).toBeLessThanOrEqual(2);
      expect(page1.body.posts.length).toBeLessThanOrEqual(2);

      // Ensure no overlap between pages when there are at least 3 posts
      const slugs0 = new Set(
        page0.body.posts.map((p: components["schemas"]["Post"]) => p.slug),
      );
      const slugs1 = new Set(
        page1.body.posts.map((p: components["schemas"]["Post"]) => p.slug),
      );
      const intersection = [...Array.from(slugs0)].filter((key) =>
        slugs1.has(key),
      );
      expect(intersection.length).toBe(0);

      // Ensure union contains created slugs
      const union = new Set([...Array.from(slugs0), ...Array.from(slugs1)]);
      const createdSlugs = [post1.slug, post2.slug, post3.slug];
      const foundCount = createdSlugs.filter((s) => union.has(s)).length;
      expect(foundCount).toBeGreaterThanOrEqual(3);

      if (cache.isActive) {
        // should cache the boardA by ID
        const boardCacheStr = await cache.valkey.get(
          `board:public:${board.boardId}`,
        );
        const boardCache = JSON.parse(
          boardCacheStr,
        ) satisfies components["schemas"]["BoardItem"];
        expect(board).toMatchObject(boardCache);
      }
    });
  });

  describe("Cursor Pagination", () => {
    let authUser: any;
    let board: any;
    let roadmap: any;

    beforeAll(async () => {
      const userData = await createUser({ isVerified: true });
      authUser = userData.user;
      board = await generateBoard({}, true);
      roadmap = await generateRoadmap({}, true);

      // Generate 15 posts for pagination
      for (let i = 0; i < 15; i++) {
        await generatePost(
          {
            userId: authUser.userId,
            boardId: board.boardId,
            roadmapId: roadmap.id,
          },
          true,
        );
      }
    });

    it("should return default first page (no after param)", async () => {
      const res = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ created: "DESC" });

      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("application/json");

      const posts: components["schemas"]["Post"][] = res.body.posts;
      expect(Array.isArray(posts)).toBeTruthy();
      expect(posts.length).toBeGreaterThan(0);

      const pageInfo = res.body.page_info;
      expect(pageInfo).toBeDefined();
      expect(typeof pageInfo.start_cursor).toBe("string");
      expect(typeof pageInfo.end_cursor).toBe("string");
      expect(typeof pageInfo.has_next_page).toBe("boolean");
      expect(typeof pageInfo.current_page).toBe("number");
    });

    it("should default to cursor pagination return default list when no '?first=' param", async () => {
      const res = await supertest(app).post("/api/v1/posts/get");

      const firstItem: components["schemas"]["Post"] = res.body.posts[0];
      const lastItem: components["schemas"]["Post"] =
        res.body.posts[res.body.posts.length - 1];

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);

      expect(res.body.results).toHaveLength(GET_POSTS_FILTER_COUNT);
      expect(res.body.posts).toHaveLength(GET_POSTS_FILTER_COUNT);
      expect(Array.isArray(res.body.results)).toBeTruthy();
      expect(Array.isArray(res.body.posts)).toBeTruthy();

      expect(res.body.page_info).toBeDefined();
      expect(typeof res.body.page_info.count).toBe("number");
      expect(typeof res.body.page_info.current_page).toBe("number");
      expect(typeof res.body.page_info.has_next_page).toBe("boolean");

      // start_cursor and end_cursor are either string (uuid) or null when no data
      const { start_cursor, end_cursor } = res.body.page_info;

      expect(typeof start_cursor).toBe("string");
      expect(typeof end_cursor).toBe("string");

      expect(res.body.page_info.start_cursor).toBe(firstItem.postId);
      expect(res.body.page_info.end_cursor).toBe(lastItem.postId);

      // total_count and total_pages should be present in cursor mode
      expect(typeof res.body.total_count).toBe("number");
    });

    it("should paginate using 'after' param and increase current_page", async () => {
      const firstPage = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ first: 5, created: "ASC" });

      expect(firstPage.status).toBe(200);
      expect(firstPage.body.page_info).toBeDefined();
      expect(firstPage.body.page_info.count).toBeLessThanOrEqual(5);

      const endCursor = firstPage.body.page_info.end_cursor;
      const firstPageId = firstPage.body.posts.map(
        (p: components["schemas"]["Post"]) => p.postId,
      );

      const secondPage = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ first: 5, after: endCursor, created: "ASC" });

      expect(secondPage.status).toBe(200);
      expect(secondPage.body.page_info).toBeDefined();
      expect(secondPage.body.page_info.current_page).toBeGreaterThanOrEqual(2);

      const secondPageId = secondPage.body.posts.map(
        (p: components["schemas"]["Post"]) => p.postId,
      );

      const overlap = secondPageId.filter((s) => firstPageId.includes(s));
      expect(overlap.length).toBe(0);

      expect(secondPage.body.page_info.current_page).toBeGreaterThanOrEqual(2);
    });

    it("should compute has_next_page correctly for small first value", async () => {
      const res = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ first: 3, created: "DESC" });

      expect(res.status).toBe(200);
      expect(res.body.page_info).toBeDefined();
      expect(res.body.page_info.count).toBeLessThanOrEqual(3);
      expect(res.body.page_info.has_next_page).toBe(true);
    });

    it("should throw VALIDATION_ERROR for invalid 'after' param", async () => {
      const res = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ first: 5, after: "not-a-uuid" });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
    });

    it("should sort posts by 'created' ASC and DESC", async () => {
      const ascRes = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ first: 5, created: "ASC" });

      const descRes = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ first: 5, created: "DESC" });

      expect(ascRes.status).toBe(200);
      expect(descRes.status).toBe(200);

      const ascDates = ascRes.body.posts.map(
        (p: components["schemas"]["Post"]) => new Date(p.createdAt),
      );
      const descDates = descRes.body.posts.map(
        (p: components["schemas"]["Post"]) => new Date(p.createdAt),
      );

      for (let i = 0; i < ascDates.length - 1; i++) {
        expect(ascDates[i].getTime()).toBeLessThanOrEqual(
          ascDates[i + 1].getTime(),
        );
      }
      for (let i = 0; i < descDates.length - 1; i++) {
        expect(descDates[i].getTime()).toBeGreaterThanOrEqual(
          descDates[i + 1].getTime(),
        );
      }
    });

    it("should handle empty '?after=' param gracefully", async () => {
      const res = await supertest(app).post("/api/v1/posts/get").query({
        after: "",
      });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(400);

      expect(res.body.code).toBe("VALIDATION_ERROR");
      expect(res.body.message).toBe("Invalid query parameters");
      expect(res.body.errors?.[0]?.message).toMatch("Invalid cursor value");
    });

    it("should handle cursor pagination correctly", async () => {
      const res1 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({ first: 3 });

      expect(res1.headers["content-type"]).toContain("application/json");
      const lastId = res1.body.results[2].postId;

      const res2 = await supertest(app)
        .post("/api/v1/posts/get")
        .send({ boardId: [board.boardId] })
        .query({
          first: 3,
          after: lastId,
        });

      expect(res2.headers["content-type"]).toContain("application/json");
      expect(res2.status).toBe(200);

      expect(res2.body.results).toHaveLength(3);
      expect(res2.body.page_info.end_cursor).toBeTypeOf("string");
      expect(res2.body.page_info.start_cursor).toBeTypeOf("string");

      const ids1 = res1.body.results.map(
        (p: components["schemas"]["Post"]) => p.postId,
      );
      const ids2 = res2.body.results.map(
        (p: components["schemas"]["Post"]) => p.postId,
      );
      expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);
    });
  });
});

// Create new posts
describe("POST /api/v1/posts", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should create a post without title", async () => {
    const board = await generateBoard({}, true);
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
        boardId: board.boardId,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);
    const postResponse = response.body.post;
    expect(postResponse.title).toBe("new idea");
    expect(postResponse.boardId).toBe(board.boardId);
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
    const board = await generateBoard({}, true);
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
        boardId: board.boardId,
      });

    expect(response.status).toBe(201);
    expect(response.body.code).toBeUndefined();

    const post = response.body.post;
    expect(post.title).toBe(title);
    expect(post.contentMarkdown).toBe(contentMarkdown);
    expect(post.userId).toBe(authUser.userId);
    expect(post.boardId).toBe(board.boardId);
  });

  describe("Board cache invalidation", () => {
    it.skipIf(!cache.isActive)(
      "should invalidate the board cache after creating a post",
      async () => {
        const board = await generateBoard({}, true);
        const { user: authUser } = await createUser({ isVerified: true });

        const cacheKey = `board:private:${board.boardId}`;
        await cache.valkey.set(
          cacheKey,
          JSON.stringify({ boardId: board.boardId, post_count: 0 }),
        );

        const response = await supertest(app)
          .post("/api/v1/posts")
          .set("Authorization", `Bearer ${authUser.authToken}`)
          .send({
            title: faker.food.dish(),
            contentMarkdown: faker.food.description(),
            boardId: board.boardId,
          });

        expect(response.status).toBe(201);
        expect(response.body.post.boardId).toBe(board.boardId);
        expect(await cache.valkey.get(cacheKey)).toBeNull();
      },
    );

    it.skipIf(!cache.isActive)(
      "should invalidate both boards after a post moves between boards",
      async () => {
        const previousBoard = await generateBoard({}, true);
        const newBoard = await generateBoard({}, true);
        const { user: author } = await createUser({ isVerified: true });

        // Moving a post between boards needs `board:assign`.
        await createRoleWithPermissions(author.userId, ["board:assign"], {
          roleName: "BoardMover",
        });

        const createResponse = await supertest(app)
          .post("/api/v1/posts")
          .set("Authorization", `Bearer ${author.authToken}`)
          .send({
            title: faker.food.dish(),
            contentMarkdown: faker.food.description(),
            boardId: previousBoard.boardId,
          });

        expect(createResponse.status).toBe(201);
        const post = createResponse.body.post;

        const previousBoardKey = `board:private:${previousBoard.boardId}`;
        const newBoardKey = `board:private:${newBoard.boardId}`;
        await cache.valkey.set(previousBoardKey, "{}");
        await cache.valkey.set(newBoardKey, "{}");

        const response = await supertest(app)
          .patch("/api/v1/posts")
          .set("Authorization", `Bearer ${author.authToken}`)
          .send({
            id: post.postId,
            title: post.title,
            boardId: newBoard.boardId,
          });

        expect(response.status).toBe(200);
        expect(response.body.post.boardId).toBe(newBoard.boardId);
        expect(await cache.valkey.get(previousBoardKey)).toBeNull();
        expect(await cache.valkey.get(newBoardKey)).toBeNull();
      },
    );
  });
});

describe("PATCH /api/v1/posts", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should allow a user with 'post:update' permission to update someone else's post", async () => {
    const board = await generateBoard({}, true);
    const roadmapA = await generateRoadmap({}, true);
    const roadmapB = await generateRoadmap({}, true);
    const { user: author } = await createUser({ isVerified: true });
    const { user: moderator } = await createUser({ isVerified: true });

    await createRoleWithPermissions(
      moderator.userId,
      ["post:update", "roadmap:assign"],
      {
        roleName: "Moderator",
      },
    );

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

  describe("Board and roadmap assignment", () => {
    it("should throw 'LICENSE_INSUFFICIENT_TIER' when updating boardId below the paid tier", async () => {
      vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
        ...ENTERPRISE_LICENSE,
        subscription_type: "pro",
        hierarchy: 0,
      });

      const previousBoard = await generateBoard({}, true);
      const newBoard = await generateBoard({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["board:assign"], {
        roleName: "BoardAssigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          boardId: previousBoard.boardId,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          boardId: newBoard.boardId,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("LICENSE_INSUFFICIENT_TIER");
      expect(res.body.message).toBe(error.middleware.license.higherPlan);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(previousBoard.boardId);
    });

    it("should throw 'LICENSE_INSUFFICIENT_TIER' when updating roadmapId below the paid tier", async () => {
      vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
        ...ENTERPRISE_LICENSE,
        subscription_type: "pro",
        hierarchy: 0,
      });

      const previousRoadmap = await generateRoadmap({}, true);
      const newRoadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["roadmap:assign"], {
        roleName: "RoadmapAssigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          roadmapId: previousRoadmap.id,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          roadmapId: newRoadmap.id,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("LICENSE_INSUFFICIENT_TIER");
      expect(res.body.message).toBe(error.middleware.license.higherPlan);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.roadmap_id).toBe(previousRoadmap.id);
    });

    it("should allow updating boardId on the 'pro' plan with 'board:assign'", async () => {
      vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
        ...ENTERPRISE_LICENSE,
        subscription_type: "pro",
        hierarchy: 1,
      });

      const previousBoard = await generateBoard({}, true);
      const newBoard = await generateBoard({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["board:assign"], {
        roleName: "BoardAssigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          boardId: previousBoard.boardId,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          boardId: newBoard.boardId,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);
      expect(res.body.post.boardId).toBe(newBoard.boardId);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(newBoard.boardId);
    });

    it("should throw 'NOT_ENOUGH_PERMISSION' when assigning a board without 'board:assign'", async () => {
      const previousBoard = await generateBoard({}, true);
      const newBoard = await generateBoard({}, true);
      const { user: author } = await createUser({ isVerified: true });

      const post = await generatePost(
        {
          userId: author.userId,
          boardId: previousBoard.boardId,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          boardId: newBoard.boardId,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");
      expect(res.body.message).toBe(error.api.roles.notEnoughPermission);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(previousBoard.boardId);
    });

    it("should throw 'NOT_ENOUGH_PERMISSION' when clearing a board without 'board:unassign'", async () => {
      const board = await generateBoard({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["board:assign"], {
        roleName: "BoardAssigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          boardId: board.boardId,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          boardId: null,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(board.boardId);
    });

    it("should clear a board when the user has 'board:unassign'", async () => {
      const board = await generateBoard({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["board:unassign"], {
        roleName: "BoardUnassigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          boardId: board.boardId,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          boardId: null,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);
      expect(res.body.post.boardId).toBeNull();

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBeNull();
    });

    it("should throw 'NOT_ENOUGH_PERMISSION' when assigning a roadmap without 'roadmap:assign'", async () => {
      const previousRoadmap = await generateRoadmap({}, true);
      const newRoadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });

      const post = await generatePost(
        {
          userId: author.userId,
          roadmapId: previousRoadmap.id,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          roadmapId: newRoadmap.id,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.roadmap_id).toBe(previousRoadmap.id);
    });

    it("should throw 'NOT_ENOUGH_PERMISSION' when clearing a roadmap without 'roadmap:unassign'", async () => {
      const roadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["roadmap:assign"], {
        roleName: "RoadmapAssigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          roadmapId: roadmap.id,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          roadmapId: null,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.roadmap_id).toBe(roadmap.id);
    });

    it("should clear a roadmap when the user has 'roadmap:unassign'", async () => {
      const roadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["roadmap:unassign"], {
        roleName: "RoadmapUnassigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          roadmapId: roadmap.id,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          roadmapId: null,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);
      expect(res.body.post.roadmap_id).toBeNull();

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.roadmap_id).toBeNull();
    });

    it("should require both permissions when updating boardId and roadmapId together", async () => {
      const previousBoard = await generateBoard({}, true);
      const newBoard = await generateBoard({}, true);
      const previousRoadmap = await generateRoadmap({}, true);
      const newRoadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["board:assign"], {
        roleName: "BoardAssigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          boardId: previousBoard.boardId,
          roadmapId: previousRoadmap.id,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          boardId: newBoard.boardId,
          roadmapId: newRoadmap.id,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NOT_ENOUGH_PERMISSION");

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(previousBoard.boardId);
      expect(persisted.roadmap_id).toBe(previousRoadmap.id);
    });

    it("should allow updating a post without board/roadmap permissions when those fields are omitted", async () => {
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

      const newTitle = `Author changed ${faker.word.words(2)}`;
      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: newTitle,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);
      expect(res.body.post.title).toBe(newTitle);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(board.boardId);
      expect(persisted.roadmap_id).toBe(roadmap.id);
    });

    it("should allow updating a post without board/roadmap permissions or paid tier when echoing unchanged boardId and roadmapId", async () => {
      vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
        ...ENTERPRISE_LICENSE,
        subscription_type: "pro",
        hierarchy: 0,
      });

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

      const newTitle = `Author edited ${faker.word.words(2)}`;
      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: newTitle,
          boardId: board.boardId,
          roadmapId: roadmap.id,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);
      expect(res.body.post.title).toBe(newTitle);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(board.boardId);
      expect(persisted.roadmap_id).toBe(roadmap.id);
    });

    it("should allow updating a post without unassign permissions or paid tier when boardId and roadmapId remain null", async () => {
      vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
        ...ENTERPRISE_LICENSE,
        subscription_type: "pro",
        hierarchy: 0,
      });

      const { user: author } = await createUser({ isVerified: true });

      const post = await generatePost(
        {
          userId: author.userId,
        },
        true,
      );

      const newTitle = `Author edited null ${faker.word.words(2)}`;
      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: newTitle,
          boardId: null,
          roadmapId: null,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);
      expect(res.body.post.title).toBe(newTitle);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBeNull();
      expect(persisted.roadmap_id).toBeNull();
    });

    it("should only require permission for the field that actually changes", async () => {
      const previousBoard = await generateBoard({}, true);
      const newBoard = await generateBoard({}, true);
      const roadmap = await generateRoadmap({}, true);
      const { user: author } = await createUser({ isVerified: true });
      await createRoleWithPermissions(author.userId, ["board:assign"], {
        roleName: "BoardAssigner",
      });

      const post = await generatePost(
        {
          userId: author.userId,
          boardId: previousBoard.boardId,
          roadmapId: roadmap.id,
        },
        true,
      );

      const res = await supertest(app)
        .patch("/api/v1/posts")
        .set("Authorization", `Bearer ${author.authToken}`)
        .send({
          id: post.postId,
          title: post.title,
          boardId: newBoard.boardId,
          roadmapId: roadmap.id,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);

      const persisted = await database("posts")
        .where({ postId: post.postId })
        .first();
      expect(persisted.boardId).toBe(newBoard.boardId);
      expect(persisted.roadmap_id).toBe(roadmap.id);
    });
  });
});

describe("DELETE /api/v1/posts", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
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
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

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
