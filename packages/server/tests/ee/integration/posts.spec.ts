import { describe, expect, it } from "vitest";
import supertest from "supertest";
import { faker } from "@faker-js/faker";

import app from "../../../src/app";
import { createUser } from "../../utils/seed/user";
import {
  board as generateBoard,
  post as generatePost,
  roadmap as generateRoadmap,
} from "../../utils/generators";
import { createRoleWithPermissions } from "../../utils/createRoleWithPermissions";
import { describeEE } from "../../utils/skipEE";
import type { IBoard, IPost } from "@logchimp/types";
import * as cache from "../../../src/cache";

// Create new posts
describeEE.skip("POST /api/v1/posts", () => {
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
    expect(postResponse.title).toBe("new post");
    expect(postResponse.boardId).toBe(board.boardId);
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
});

// Get posts with filters
describeEE.skip("POST /api/v1/posts/get", () => {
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
        limit: 10,
        page: 1,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const posts = response.body.posts;
    expect(Array.isArray(posts)).toBeTruthy();
    expect(posts.length).toBeGreaterThanOrEqual(2);

    // All returned posts should belong to boardA
    posts.forEach((p: IPost) => {
      expect(p.board.boardId).toBe(boardA.boardId);
      expect(p.board).toBeDefined();
      expect(p.roadmap).toBeDefined();
      expect(Array.isArray(p.voters.votes)).toBeTruthy();
    });

    const slugs = posts.map((p: IPost) => p.slug);
    expect(slugs).toEqual(expect.arrayContaining([post1.slug, postA2.slug]));

    if (cache.isActive) {
      // should cache the boardA by ID
      const boardACacheStr = await cache.valkey.get(
        `board:public:${boardA.boardId}`,
      );
      const boardACache = JSON.parse(boardACacheStr) satisfies IBoard;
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
      limit: 10,
      page: 1,
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const posts = response.body.posts;
    expect(posts.length).toBeGreaterThanOrEqual(1);
    posts.forEach((p: IPost) => {
      expect(p.roadmap.id).toBe(roadmapA.id);
    });
    expect(posts.map((p: IPost) => p.slug)).toEqual(
      expect.arrayContaining([postR1.slug]),
    );
  });

  it("should paginate results with limit and page", async () => {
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
      .send({ boardId: [board.boardId], limit: 2, page: 1, userId: "" });
    const page1 = await supertest(app)
      .post("/api/v1/posts/get")
      .send({ boardId: [board.boardId], limit: 2, page: 2, userId: "" });

    expect(page0.status).toBe(200);
    expect(page1.status).toBe(200);
    expect(page0.headers["content-type"]).toContain("application/json");
    expect(page1.headers["content-type"]).toContain("application/json");
    expect(page0.body.posts.length).toBeLessThanOrEqual(2);
    expect(page1.body.posts.length).toBeLessThanOrEqual(2);

    // Ensure no overlap between pages when there are at least 3 posts
    const slugs0 = new Set(page0.body.posts.map((p: IPost) => p.slug));
    const slugs1 = new Set(page1.body.posts.map((p: IPost) => p.slug));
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
      const boardCache = JSON.parse(boardCacheStr) satisfies IBoard;
      expect(board).toMatchObject(boardCache);
    }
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
      .send({
        boardId: [board.boardId],
        created: "ASC",
        limit: 10,
        page: 1,
        userId: "",
      });

    expect(asc.headers["content-type"]).toContain("application/json");
    expect(asc.status).toBe(200);

    const ascSlugs = asc.body.posts.map((p: IPost) => p.slug);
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
      const boardCache = JSON.parse(boardCacheStr) satisfies IBoard;
      expect(board).toMatchObject(boardCache);
    }
  });
});

// Get post by slug
describeEE.skip("POST /api/v1/posts/slug", () => {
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
});
