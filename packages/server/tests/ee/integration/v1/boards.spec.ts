import { afterAll, beforeAll, expect, it, vi } from "vitest";
import supertest from "supertest";
import { faker } from "@faker-js/faker";
import type { components } from "@logchimp/api-ts-types";

import app from "../../utils/app";
import database from "../../../../src/database";
import {
  board as generateBoards,
  type BoardInsertRecord,
} from "../../../utils/generators";
import { createUser } from "../../../utils/seed/user";
import { createRoleWithPermissions } from "../../../utils/createRoleWithPermissions";
import { licenseService } from "../../../../src/ee/do-not-remove/services/LicenseService";
import { ENTERPRISE_LICENSE } from "../../utils";

// Get all boards
describe("GET /api/v1/boards", () => {
  beforeAll(async () => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
    const requiredBoards = 20;
    const existingBoardsCountResult = await database("boards")
      .count<{ count: string }>({ count: "*" })
      .first();
    const existingBoardsCount = Number.parseInt(
      existingBoardsCountResult?.count || "0",
      10,
    );

    if (existingBoardsCount < requiredBoards) {
      const boards: BoardInsertRecord[] = [];
      const trx = await database.transaction();

      for (let i = 0; i < requiredBoards; i++) {
        const board = await generateBoards(
          {
            display: true,
          },
          false,
        );
        boards.push(board);
      }

      await database.batchInsert("boards", boards).transacting(trx);
      await trx.commit();
    }
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should get an Array of boards", async () => {
    const response = await supertest(app).get("/api/v1/boards");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.boards).toBeInstanceOf(Array);
  });

  it("should get filtered boards in default filter values", async () => {
    const filterQuery = {
      // default page num is 0
      // page: 0,
      // default and max limit is 10
      // limit: 10,
      // default 'ASC' order
      // created: "ASC",
    };

    const response = await supertest(app)
      .get("/api/v1/boards")
      .query(filterQuery);

    const responseBoards: components["schemas"]["BoardDetail"][] =
      response.body.boards;

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(responseBoards).toHaveLength(10);

    const boardCreationDates = responseBoards.map(
      (board: components["schemas"]["BoardDetail"]) =>
        new Date(board.createdAt),
    );

    for (let i = 0; i < boardCreationDates.length - 1; i++) {
      const curr = boardCreationDates[i].getTime();
      const next = boardCreationDates[i + 1].getTime();
      expect(curr).to.be.at.most(next);
    }
  });

  it("should get 5 filtered boards, in page 3, 'DESC' order", async () => {
    const response = await supertest(app).get("/api/v1/boards").query({
      page: 2,
      limit: 5,
      created: "DESC",
    });

    const responseBoards: components["schemas"]["BoardDetail"][] =
      response.body.boards;

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(responseBoards).toHaveLength(5);

    const boardCreationDates = responseBoards.map(
      (board: components["schemas"]["BoardDetail"]) =>
        new Date(board.createdAt),
    );

    for (let i = 0; i < boardCreationDates.length - 1; i++) {
      const curr = boardCreationDates[i].getTime();
      const next = boardCreationDates[i + 1].getTime();
      expect(curr).to.be.at.least(next);
    }
  });

  describe("Offset pagination", () => {
    describe("'?page=' param", () => {
      it("should coerce page=0 and page=-1 to page=1 in offset mode", async () => {
        const page0 = await supertest(app)
          .get("/api/v1/boards")
          .query({ first: 5, page: 0, created: "ASC" });

        const pageNeg1 = await supertest(app)
          .get("/api/v1/boards")
          .query({ first: 5, page: -1, created: "ASC" });

        const page1 = await supertest(app)
          .get("/api/v1/boards")
          .query({ first: 5, page: 1, created: "ASC" });

        const ids0 = page0.body.boards.map(
          (b: components["schemas"]["BoardDetail"]) => b.boardId,
        );
        const idsNeg1 = pageNeg1.body.boards.map(
          (b: components["schemas"]["BoardDetail"]) => b.boardId,
        );
        const ids1 = page1.body.boards.map(
          (b: components["schemas"]["BoardDetail"]) => b.boardId,
        );

        expect(ids0).toEqual(ids1);
        expect(idsNeg1).toEqual(ids1);
      });

      it("should get an empty boards Array for large '?page=1000'", async () => {
        const response = await supertest(app).get("/api/v1/boards").query({
          page: 1000,
          created: "DESC",
        });

        const responseBoards: components["schemas"]["BoardDetail"][] =
          response.body.boards;

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(200);
        expect(responseBoards).toHaveLength(0);
      });
    });

    describe("'?created=' param", () => {
      it("should get filtered boards in 'DESC' order", async () => {
        const response = await supertest(app).get("/api/v1/boards").query({
          page: 1,
          created: "DESC",
        });

        const responseBoards = response.body
          .boards as components["schemas"]["FilterBoardResponseBody"]["boards"];

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(200);
        expect(responseBoards).toHaveLength(10);

        const boardCreationDates = responseBoards.map(
          (board: components["schemas"]["BoardDetail"]) =>
            new Date(board.createdAt),
        );

        for (let i = 0; i < boardCreationDates.length - 1; i++) {
          const curr = boardCreationDates[i].getTime();
          const next = boardCreationDates[i + 1].getTime();
          expect(curr).to.be.at.least(next);
        }
      });
    });

    describe("'?limit=' param", () => {
      it("should get 2 filtered boards in 'DESC' order", async () => {
        const response = await supertest(app).get("/api/v1/boards").query({
          page: 1,
          limit: 2,
          created: "DESC",
        });

        const responseBoards = response.body
          .boards as components["schemas"]["FilterBoardResponseBody"]["boards"];

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(200);
        expect(responseBoards).toHaveLength(2);

        const boardCreationDates = responseBoards.map(
          (board: components["schemas"]["BoardDetail"]) =>
            new Date(board.createdAt),
        );

        for (let i = 0; i < boardCreationDates.length - 1; i++) {
          const curr = boardCreationDates[i].getTime();
          const next = boardCreationDates[i + 1].getTime();
          expect(curr).to.be.at.least(next);
        }
      });

      it("should get 15 boards, fallback to cap value of 10 boards in 'ASC' order", async () => {
        const response = await supertest(app).get("/api/v1/boards").query({
          page: 1,
          limit: 15,
          created: "ASC",
        });

        const responseBoards = response.body
          .boards as components["schemas"]["FilterBoardResponseBody"]["boards"];

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(200);
        expect(responseBoards).toHaveLength(10);

        const boardCreationDates = responseBoards.map(
          (board: components["schemas"]["BoardDetail"]) =>
            new Date(board.createdAt),
        );

        for (let i = 0; i < boardCreationDates.length - 1; i++) {
          const curr = boardCreationDates[i].getTime();
          const next = boardCreationDates[i + 1].getTime();
          expect(curr).to.be.at.most(next);
        }
      });
    });
  });

  describe("Cursor pagination", () => {
    describe("'?first=' param", () => {
      it("should return default list when no '?first=' param", async () => {
        const res = await supertest(app).get("/api/v1/boards");

        const firstItem: components["schemas"]["BoardPrivate"] =
          res.body.results[0];
        const lastItem: components["schemas"]["BoardPrivate"] =
          res.body.results[res.body.results.length - 1];

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(200);

        expect(res.body.results).toHaveLength(10);
        expect(res.body.boards).toHaveLength(10);
        expect(Array.isArray(res.body.results)).toBeTruthy();
        expect(Array.isArray(res.body.boards)).toBeTruthy();

        expect(res.body.page_info).toBeDefined();
        expect(typeof res.body.page_info.count).toBe("number");
        expect(typeof res.body.page_info.current_page).toBe("number");
        expect(typeof res.body.page_info.has_next_page).toBe("boolean");

        expect(res.body.page_info.start_cursor).toBe(firstItem.boardId);
        expect(res.body.page_info.end_cursor).toBe(lastItem.boardId);
        expect(res.body.page_info.start_cursor).toBeTypeOf("string");
        expect(res.body.page_info.end_cursor).toBeTypeOf("string");
        expect(res.body.page_info.has_next_page).toBe(true);

        // expect(res.body.total_count).toBe(15);
      });

      it("should return 5 items per page with '?first=5'", async () => {
        const res = await supertest(app)
          .get("/api/v1/boards")
          .query({ first: 5 });

        const firstItem: components["schemas"]["BoardPrivate"] =
          res.body.results[0];
        const lastItem: components["schemas"]["BoardPrivate"] =
          res.body.results[res.body.results.length - 1];

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(200);

        expect(res.body.results).toHaveLength(5);
        expect(res.body.boards).toHaveLength(5);
        expect(Array.isArray(res.body.results)).toBeTruthy();
        expect(Array.isArray(res.body.boards)).toBeTruthy();

        expect(res.body.page_info.start_cursor).toBe(firstItem.boardId);
        expect(res.body.page_info.end_cursor).toBe(lastItem.boardId);
        expect(res.body.page_info.start_cursor).toBeTypeOf("string");
        expect(res.body.page_info.end_cursor).toBeTypeOf("string");
        expect(res.body.page_info.has_next_page).toBe(true);
        expect(res.body.page_info.end_cursor).not.toBe(
          res.body.page_info.start_cursor,
        );
        expect(res.body.page_info.count).toBe(5);

        // expect(res.body.total_pages).toBe(2); // 10 public / 5 per page
        // expect(res.body.total_count).toBe(10);
      });

      it("should cap the '?first=' param value with 20 max items", async () => {
        const res = await supertest(app)
          .get("/api/v1/boards")
          .query({ first: 25 });

        const firstItem: components["schemas"]["BoardPrivate"] =
          res.body.results[0];
        const lastItem: components["schemas"]["BoardPrivate"] =
          res.body.results[res.body.results.length - 1];

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(200);

        expect(res.body.results).toHaveLength(10);
        expect(res.body.boards).toHaveLength(10);
        expect(Array.isArray(res.body.results)).toBeTruthy();
        expect(Array.isArray(res.body.boards)).toBeTruthy();

        expect(res.body.page_info.start_cursor).toBe(firstItem.boardId);
        expect(res.body.page_info.end_cursor).toBe(lastItem.boardId);
        expect(res.body.page_info.start_cursor).toBeTypeOf("string");
        expect(res.body.page_info.end_cursor).toBeTypeOf("string");
        expect(res.body.page_info.has_next_page).toBe(true);
        expect(res.body.page_info.end_cursor).not.toBe(
          res.body.page_info.start_cursor,
        );
      });

      it("should throw 'VALIDATION_ERROR' error on '?first=0'", async () => {
        const response = await supertest(app)
          .get("/api/v1/boards")
          .query({ first: 0 });

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.status).toBe(400);

        expect(response.body.code).toBe("VALIDATION_ERROR");
        expect(response.body.message).toBe("Invalid query parameters");
        expect(response.body.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              message: "Too small: expected number to be >=1",
            }),
          ]),
        );
      });
    });

    describe("'?after=' param", () => {
      it("should handle cursor pagination correctly", async () => {
        const res1 = await supertest(app)
          .get("/api/v1/boards")
          .query({ first: 3 });
        expect(res1.headers["content-type"]).toContain("application/json");
        const res1Body =
          res1.body as components["schemas"]["FilterBoardResponseBody"];
        const lastId = res1Body.results[2].boardId;

        const res2 = await supertest(app).get("/api/v1/boards").query({
          first: 3,
          after: lastId,
        });
        const res2Body =
          res2.body as components["schemas"]["FilterBoardResponseBody"];
        expect(res2.headers["content-type"]).toContain("application/json");
        expect(res2.status).toBe(200);
        expect(res2Body.results).toHaveLength(3);
        expect(res2Body.page_info.end_cursor).toBeTypeOf("string");
        expect(res2Body.page_info.start_cursor).toBeTypeOf("string");

        const ids1 = res1Body.results.map(
          (r: components["schemas"]["BoardPrivate"]) => r.boardId,
        );
        const ids2 = res2Body.results.map(
          (r: components["schemas"]["BoardPrivate"]) => r.boardId,
        );
        expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);
      });

      it("should throw 'VALIDATION_ERROR' error for invalid '?after=' param", async () => {
        const res = await supertest(app).get("/api/v1/boards").query({
          after: "invalid-uuid",
        });

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(400);
        expect(res.body.code).toBe("VALIDATION_ERROR");
        expect(res.body.errors).toBeDefined();
      });

      it("should handle empty '?after=' param gracefully", async () => {
        const res = await supertest(app).get("/api/v1/boards").query({
          after: "",
        });

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(400);

        expect(res.body.code).toBe("VALIDATION_ERROR");
        expect(res.body.message).toBe("Invalid query parameters");
        expect(res.body.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              message: "Invalid cursor value",
            }),
          ]),
        );
      });
    });
  });
});

// Get boards by URL
describe("GET /boards/:url", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  const testCasesArr = [
    "BOARD_NOT_FOUND",
    "undefined",
    "null",
    null,
    undefined,
    "456575634",
    "board name with spaces",
    "board+with+plus",
    "board#with#hash",
    "a@@@@@@@@",
    "a".repeat(5000), // 5000 characters
    "बोर्ड",
    "...",
    "😀️😇️",
  ];

  it.each(testCasesArr)(
    "should throw error \"BOARD_NOT_FOUND\" for '%s'",
    async (name) => {
      const res = await supertest(app).get(`/api/v1/boards/${name}`);
      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("BOARD_NOT_FOUND");
    },
  );

  ["*&^(*&$%&*^&%&^%*"].map((name) =>
    it(`should throw error "DECODE_URI_ERROR" for '${name}' board`, async () => {
      const res = await supertest(app).get(`/api/v1/boards/${name}`);
      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("DECODE_URI_ERROR");
    }),
  );

  it("should get public board by url [unauth]", async () => {
    const board: BoardInsertRecord = await generateBoards(
      {
        display: true,
      },
      true,
    );
    const { updatedAt, ...boardCheck } = board;

    const response = await supertest(app).get(`/api/v1/boards/${board.url}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    expect(response.body.board).toStrictEqual({
      ...boardCheck,
      post_count: 0,
    });
  });

  it("should not get private board by url [unauth]", async () => {
    const board: BoardInsertRecord = await generateBoards(
      {
        display: false,
      },
      true,
    );

    const response = await supertest(app).get(`/api/v1/boards/${board.url}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should get private board by url [auth with board:read]", async () => {
    const board: BoardInsertRecord = await generateBoards(
      { display: false },
      true,
    );
    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, ["board:read"], {
      roleName: "Board Reader",
    });

    const response = await supertest(app)
      .get(`/api/v1/boards/${board.url}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.board.boardId).toBe(board.boardId);
  });
});

// Search board by name
describe("GET /boards/search/:name", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).get("/api/v1/boards/search/name");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error not having 'board:read' permission", async () => {
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .get("/api/v1/boards/search/name")
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  const zeroSearchResultsArr = [
    "BOARD_NOT_FOUND",
    "undefined",
    "null",
    "456575634",
    "board name with spaces",
    "board+with+plus",
    "board#with#hash",
    "a@@@@@@@@",
  ];

  it.each(zeroSearchResultsArr)(
    `should return 0 search results for '%s' boards`,
    async (name) => {
      const { user: authUser } = await createUser();
      await createRoleWithPermissions(authUser.userId, ["board:read"], {
        roleName: "Board Reader",
      });

      const i =
        name === null || name === undefined || name === ""
          ? name
          : `${name}-${faker.string.alphanumeric(8)}`;

      const response = await supertest(app)
        .get(`/api/v1/boards/search/${encodeURIComponent(i)}`)
        .set("Authorization", `Bearer ${authUser.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);
      expect(response.body.boards).toHaveLength(0);
    },
  );

  ["*&^(*&$%&*^&%&^%*"].map((name) =>
    it(`should return 0 search results for '${name}' boards`, async () => {
      const { user: authUser } = await createUser();
      await createRoleWithPermissions(authUser.userId, ["board:read"], {
        roleName: "Board Reader",
      });

      const response = await supertest(app)
        .get(`/api/v1/boards/search/${name}`)
        .set("Authorization", `Bearer ${authUser.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("DECODE_URI_ERROR");
    }),
  );

  const boardName = faker.commerce
    .productName()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .substring(0, 50)
    .replace(/^-+|-+$/g, "");
  it(`should show 2 "${boardName}" matching boards`, async () => {
    const board1 = await generateBoards(
      {
        name: `${boardName}_one`,
      },
      true,
    );
    const board2 = await generateBoards(
      {
        name: `${boardName}_two`,
      },
      true,
    );

    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, ["board:read"], {
      roleName: "Board Reader",
    });

    const response = await supertest(app)
      .get(`/api/v1/boards/search/${boardName}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const boards = response.body.boards;
    expect(boards).toHaveLength(2);

    expect(boards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          boardId: board1.boardId,
          name: board1.name,
          url: board1.url,
          color: board1.color,
          display: board1.display,
        }),
        expect.objectContaining({
          boardId: board2.boardId,
          name: board2.name,
          url: board2.url,
          color: board2.color,
          display: board2.display,
        }),
      ]),
    );
  });

  const searchSpecialCases = [
    { name: "emoji board 🚀", searchTerm: "emoji" },
    { name: "emoji board 🚀", searchTerm: "🚀" },
    { name: "unicode बोर्ड", searchTerm: "बोर्ड" },
    { name: "board with spaces", searchTerm: "with spaces" },
    { name: "board+with+plus", searchTerm: "+" },
    { name: "board#with#hash", searchTerm: "#" },
    { name: "Hello World!!!", searchTerm: "!" },
    { name: "a@@@@@@@@", searchTerm: "a@@" },
    { name: "completion 100% ready", searchTerm: "100%" },
    { name: "board_with_underscore", searchTerm: "_" },
    { name: "board\\with\\backslash", searchTerm: "\\" },
  ];

  it.each(searchSpecialCases)(
    "should find board named '$name' when searching for '$searchTerm'",
    async ({ name, searchTerm }) => {
      const board = await generateBoards({ name, display: true }, true);
      const nonMatchingBoard = await generateBoards(
        { name: "unrelated", display: true },
        true,
      );

      const { user: authUser } = await createUser();
      await createRoleWithPermissions(authUser.userId, ["board:read"], {
        roleName: "Board Reader",
      });

      const response = await supertest(app)
        .get(`/api/v1/boards/search/${encodeURIComponent(searchTerm)}`)
        .set("Authorization", `Bearer ${authUser.authToken}`);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);

      const boards = response.body.boards;
      expect(boards.length).toBeGreaterThanOrEqual(1);
      expect(
        boards.map((b: components["schemas"]["BoardPrivate"]) => b.boardId),
      ).not.toContain(nonMatchingBoard.boardId);

      expect(boards).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            boardId: board.boardId,
            name: board.name,
            url: board.url,
          }),
        ]),
      );
    },
  );

  it("should search board by URL", async () => {
    const urlSuffix = faker.string.alphanumeric(8).toLowerCase();
    const url = faker.string.alphanumeric(5).toLowerCase() + urlSuffix;
    const board = await generateBoards(
      {
        url,
      },
      true,
    );

    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, ["board:read"], {
      roleName: "Board Reader",
    });

    const response = await supertest(app)
      .get(`/api/v1/boards/search/${encodeURIComponent(urlSuffix)}`)
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const boards = response.body.boards;
    expect(boards.length).toBe(1);

    const board1 = boards[0];
    expect(board1.name).toBe(board.name);
    expect(board1.url).toBe(url);
  });
});

// Create new boards
describe("POST /api/v1/boards", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).post("/api/v1/boards");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT'", async () => {
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .post("/api/v1/boards")
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  it("should throw error not having 'board:create' permission", async () => {
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .post("/api/v1/boards")
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  describe("", () => {
    let createUserResponse:
      | components["schemas"]["LoginResponseBody"]
      | undefined;
    beforeAll(async () => {
      createUserResponse = await createUser({
        isVerified: true,
      });
      await createRoleWithPermissions(
        createUserResponse.user.userId,
        ["board:create"],
        {
          roleName: "Board Creator",
        },
      );
    });

    // --- line break ---

    const testCasesArr = [
      { input: "feature requests", expected: "feature requests" },
      { input: "undefined", expected: "undefined" },
      { input: "null", expected: "null" },
      { input: null, expected: "new board" },
      { input: undefined, expected: "new board" },
      { input: "456575634", expected: "456575634" },
      { input: "board name with spaces", expected: "board name with spaces" },
      { input: "board+with+plus", expected: "board+with+plus" },
      { input: "board#with#hash", expected: "board#with#hash" },
      { input: "a@@@@@@@@", expected: "a@@@@@@@@" },
      { input: "बोर्ड", expected: "बोर्ड" },
      { input: ".", expected: "." },
      { input: "...", expected: "..." },
      { input: "../...", expected: "../..." },
      { input: "😀️😈️", expected: "😀️😈️" },
    ];

    it.each(testCasesArr)(
      `should create with name: '$input'`,
      async ({ input, expected }) => {
        const unique = `${input ?? "empty"}-${faker.string.alphanumeric(8)}`;
        const i =
          input === null || input === undefined || input === ""
            ? input
            : unique;
        const e = expected === "new board" ? "new board" : unique;

        const res = await supertest(app)
          .post("/api/v1/boards")
          .set("Authorization", `Bearer ${createUserResponse.user.authToken}`)
          .send({ name: i, display: true });

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(201);

        const board = res.body.board;
        expect(board.name).toBe(e);
        expect(board.display).toBe(true);
      },
    );

    const fullBoardSuffix = faker.string.alphanumeric(8).toLowerCase();
    const createBoardCases = [
      {
        description: "all supported fields",
        body: {
          name: `Full Board ${fullBoardSuffix}`,
          url: `Full-Board ${fullBoardSuffix}`,
          color: "a1b2c3",
          view_voters: false,
          display: true,
        },
        expected: {
          name: `Full Board ${fullBoardSuffix}`,
          url: `full-board-${fullBoardSuffix}`,
          color: "a1b2c3",
          view_voters: false,
          display: true,
        },
      },
      {
        description: "50 characters long name",
        body: {
          name: "a".repeat(50),
        },
        expected: {
          name: "a".repeat(50),
        },
      },
      {
        description: "50 characters, 100 UTF-16 code units",
        body: {
          name: "😀".repeat(50),
        },
        expected: {
          name: "😀".repeat(50),
        },
      },
      {
        description: "the name is trimmed before the length check",
        body: {
          name: `  ${"b".repeat(50)}   `,
        },
        expected: {
          name: "b".repeat(50),
        },
      },
      {
        description: "a fallback url when 'url' is omitted",
        body: { name: `Board ${faker.string.alphanumeric(8)}` },
        expected: { url: /^new-board-[0-9a-z]{10}$/ },
      },
      {
        description: "a fallback url when 'url' is null",
        body: { name: `Board ${faker.string.alphanumeric(8)}`, url: null },
        expected: { url: /^new-board-[0-9a-z]{10}$/ },
      },
      {
        description: "a hex color when 'color' is omitted",
        body: { name: `Board ${faker.string.alphanumeric(8)}` },
        expected: { color: /^[0-9a-f]{6}$/ },
      },
      {
        description:
          "database defaults when 'display' and 'view_voters' are omitted",
        body: { name: `Board ${faker.string.alphanumeric(8)}` },
        expected: { display: false, view_voters: true },
      },
      {
        description: "3-character color '0af'",
        body: { name: `Board ${faker.string.alphanumeric(8)}`, color: "0af" },
        expected: { color: "0af" },
      },
      {
        description: "6-character color 'a1b2c3'",
        body: {
          name: `Board ${faker.string.alphanumeric(8)}`,
          color: "a1b2c3",
        },
        expected: { color: "a1b2c3" },
      },
      {
        description: "uppercase 3-character color 'ABC'",
        body: { name: `Board ${faker.string.alphanumeric(8)}`, color: "ABC" },
        expected: { color: "ABC" },
      },
      {
        description: "uppercase 6-character color 'ABCDEF'",
        body: {
          name: `Board ${faker.string.alphanumeric(8)}`,
          color: "ABCDEF",
        },
        expected: { color: "ABCDEF" },
      },
    ];

    it.each(createBoardCases)(
      "should create a board with $description",
      async ({ body, expected }) => {
        const res = await supertest(app)
          .post("/api/v1/boards")
          .set("Authorization", `Bearer ${createUserResponse.user.authToken}`)
          .send(body);

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(201);

        const board = res.body.board;
        for (const [field, value] of Object.entries(expected)) {
          if (value instanceof RegExp) {
            expect(board[field]).toMatch(value);
          } else {
            expect(board[field]).toBe(value);
          }
        }
      },
    );

    const slugCreateCases = [
      { input: "Feature Requests", expected: "feature-requests" },
      { input: "board+with+plus", expected: "board-with-plus" },
      { input: "a@@@@@@@@", expected: "a" },
      { input: "बोर्ड", expected: "" },
      { input: "😀️😈️", expected: "" },
      { input: "../...", expected: "" },
      { input: "Hello World!!!", expected: "hello-world" },
      { input: "  multiple   spaces  ", expected: "multiple-spaces" },
      { input: "UPPERCASE-SLUG", expected: "uppercase-slug" },
    ];

    it.each(slugCreateCases)(
      "should sanitise board url '$input' on create",
      async ({ input, expected }) => {
        const base = faker.string.alphanumeric(8).toLowerCase();
        const url = `${base} ${input}`;

        const res = await supertest(app)
          .post("/api/v1/boards")
          .set("Authorization", `Bearer ${createUserResponse.user.authToken}`)
          .send({ name: `Board ${faker.string.alphanumeric(8)}`, url });

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(201);
        expect(res.body.board.url).toBe(
          expected === "" ? base : `${base}-${expected}`,
        );
      },
    );

    it("should throw 'BOARD_URL_EXISTS' when creating a board with an existing URL", async () => {
      const existingUrl = `existing-${faker.string.alphanumeric(8).toLowerCase()}`;
      await generateBoards({ url: existingUrl }, true);

      for (const url of [existingUrl, existingUrl.toUpperCase()]) {
        const res = await supertest(app)
          .post("/api/v1/boards")
          .set("Authorization", `Bearer ${createUserResponse.user.authToken}`)
          .send({ name: `Board ${faker.string.alphanumeric(8)}`, url });

        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.status).toBe(409);
        expect(res.body.message).toBe("Board url already exists");
        expect(res.body.code).toBe("BOARD_URL_EXISTS");
      }
    });

    describe("Validation Errors", () => {
      const validationTestCases = [
        // {
        //   testName: "NAME_MIN_LENGTH on empty name",
        //   body: { name: "", display: true },
        //   expectedError: {
        //     message: "Board name cannot be empty.",
        //     code: "NAME_MIN_LENGTH",
        //   },
        // },
        {
          testName: "NAME_MAX_LENGTH on name longer than 50 characters",
          body: { name: "a".repeat(51), display: true },
          expectedError: {
            message: "Board name cannot exceed 50 characters.",
            code: "NAME_MAX_LENGTH",
          },
        },
        {
          testName: "INVALID_HEX_COLOR_CODE on invalid hex characters",
          body: {
            name: "feature requests",
            color: "gggggg",
            display: true,
          },
          expectedError: {
            message: "Please enter a valid color code",
            code: "INVALID_HEX_COLOR_CODE",
          },
        },
        {
          testName: "INVALID_HEX_COLOR_CODE on color with hash prefix",
          body: {
            name: "feature requests",
            color: "#00aaff",
            display: true,
          },
          expectedError: {
            message: "Please enter a valid color code",
            code: "INVALID_HEX_COLOR_CODE",
          },
        },
        {
          testName: "INVALID_HEX_COLOR_CODE on non-hex string",
          body: {
            name: "feature requests",
            color: "not-a-hex-code",
            display: true,
          },
          expectedError: {
            message: "Please enter a valid color code",
            code: "INVALID_HEX_COLOR_CODE",
          },
        },
        {
          testName: "INVALID_HEX_COLOR_CODE on too short color",
          body: { name: "feature requests", color: "ab", display: true },
          expectedError: {
            message: "Please enter a valid color code",
            code: "INVALID_HEX_COLOR_CODE",
          },
        },
        {
          testName: "INVALID_HEX_COLOR_CODE on too long color",
          body: {
            name: "feature requests",
            color: "aabbccdd",
            display: true,
          },
          expectedError: {
            message: "Please enter a valid color code",
            code: "INVALID_HEX_COLOR_CODE",
          },
        },
        {
          testName: "BOOLEAN_EXPECTED on display='true'",
          body: { name: "feature requests", display: "true" },
          expectedError: {
            message: "Boolean value expected",
            code: "BOOLEAN_EXPECTED",
          },
        },
        {
          testName: "BOOLEAN_EXPECTED on display=1",
          body: { name: "feature requests", display: 1 },
          expectedError: {
            message: "Boolean value expected",
            code: "BOOLEAN_EXPECTED",
          },
        },
        {
          testName: "BOOLEAN_EXPECTED on view_voters='true'",
          body: { name: "feature requests", view_voters: "true" },
          expectedError: {
            message: "Boolean value expected",
            code: "BOOLEAN_EXPECTED",
          },
        },
        {
          testName: "BOOLEAN_EXPECTED on view_voters=0",
          body: { name: "feature requests", view_voters: 0 },
          expectedError: {
            message: "Boolean value expected",
            code: "BOOLEAN_EXPECTED",
          },
        },
      ];

      it.each(validationTestCases)(
        "should throw error $testName",
        async ({ body, expectedError }) => {
          const res = await supertest(app)
            .post("/api/v1/boards")
            .set("Authorization", `Bearer ${createUserResponse.user.authToken}`)
            .send(body);

          expect(res.headers["content-type"]).toContain("application/json");
          expect(res.status).toBe(400);
          expect(res.body.code).toBe("VALIDATION_ERROR");
          expect(res.body.message).toBe("Invalid body parameters");
          expect(res.body.errors).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                message: expectedError.message,
                code: expectedError.code,
              }),
            ]),
          );
        },
      );
    });
  });
});

// Update board
describe("PATCH /api/v1/boards", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).patch("/api/v1/boards");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT'", async () => {
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .patch("/api/v1/boards")
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  it("should throw error 'BOARD_NOT_FOUND'", async () => {
    const { user: authUser } = await createUser();

    await createRoleWithPermissions(authUser.userId, ["board:update"], {
      roleName: "Board Patcher",
    });

    const response = await supertest(app)
      .patch("/api/v1/boards")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        boardId: faker.string.uuid(),
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("BOARD_NOT_FOUND");
  });

  it("should throw error not having 'board:update' permission", async () => {
    const board: BoardInsertRecord = await generateBoards({}, true);
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .patch("/api/v1/boards")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        boardId: board.boardId,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should throw error 'BOARD_ID_OR_URL_MISSING'", async () => {
    const { user: authUser } = await createUser();
    await createRoleWithPermissions(authUser.userId, ["board:update"], {
      roleName: "Board Patcher",
    });

    const response = await supertest(app)
      .patch("/api/v1/boards")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send();

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("BOARD_ID_OR_URL_MISSING");
  });

  describe("Validation Errors", () => {
    const testCases = [
      {
        testName: "BOARD_NAME_MISSING on empty name",
        omitField: null,
        overrideFields: {
          name: "",
        },
        expectedError: {
          message: "Board name missing",
          code: "BOARD_NAME_MISSING",
        },
        expectedStatus: 400,
      },
      {
        testName: "BOARD_NAME_MISSING",
        omitField: "name",
        expectedError: {
          message: "Board name missing",
          code: "BOARD_NAME_MISSING",
        },
        expectedStatus: 400,
      },
      {
        testName: "BOARD_URL_MISSING on empty url",
        omitField: null,
        overrideFields: {
          url: "",
        },
        expectedError: {
          message: "Board url cannot be empty",
          code: "BOARD_URL_MISSING",
        },
        expectedStatus: 400,
      },
      {
        testName: "BOARD_URL_MISSING on 'null' url",
        omitField: null,
        overrideFields: {
          url: null,
        },
        expectedError: {
          message: "Board url cannot be empty",
          code: "BOARD_URL_MISSING",
        },
        expectedStatus: 400,
      },
      {
        testName: "INVALID_HEX_COLOR_CODE for invalid hex characters",
        omitField: null,
        overrideFields: { color: "gggggg" }, // Invalid hex characters
        expectedError: {
          message: "Please enter a valid color code",
          code: "INVALID_HEX_COLOR_CODE",
        },
        expectedStatus: 400,
      },
      {
        testName: "INVALID_HEX_COLOR_CODE for color with hash prefix",
        omitField: null,
        overrideFields: { color: "#00aaff" }, // Hash prefix not allowed
        expectedError: {
          message: "Please enter a valid color code",
          code: "INVALID_HEX_COLOR_CODE",
        },
        expectedStatus: 400,
      },
      {
        testName: "INVALID_HEX_COLOR_CODE for random string",
        omitField: null,
        overrideFields: { color: "not-a-hex-code" }, // Random string
        expectedError: {
          message: "Please enter a valid color code",
          code: "INVALID_HEX_COLOR_CODE",
        },
        expectedStatus: 400,
      },
      {
        testName: "INVALID_HEX_COLOR_CODE for too short color",
        omitField: null,
        overrideFields: { color: "ab" }, // Only 2 characters
        expectedError: {
          message: "Please enter a valid color code",
          code: "INVALID_HEX_COLOR_CODE",
        },
        expectedStatus: 400,
      },
      {
        testName: "INVALID_HEX_COLOR_CODE for too long color",
        omitField: null,
        overrideFields: { color: "aabbccdd" }, // 8 characters
        expectedError: {
          message: "Please enter a valid color code",
          code: "INVALID_HEX_COLOR_CODE",
        },
        expectedStatus: 400,
      },
      {
        testName: "BOOLEAN_EXPECTED for view_voters='true'",
        omitField: null,
        overrideFields: { view_voters: "true" }, // String instead of boolean
        expectedError: {
          message: "Boolean value expected",
          code: "BOOLEAN_EXPECTED",
        },
        expectedStatus: 400,
      },
      {
        testName: "BOOLEAN_EXPECTED for view_voters=0",
        omitField: null,
        overrideFields: { view_voters: 0 }, // Number instead of boolean
        expectedError: {
          message: "Boolean value expected",
          code: "BOOLEAN_EXPECTED",
        },
        expectedStatus: 400,
      },
      {
        testName: "BOOLEAN_EXPECTED for display=1",
        omitField: null,
        overrideFields: { display: 1 }, // Number instead of boolean
        expectedError: {
          message: "Boolean value expected",
          code: "BOOLEAN_EXPECTED",
        },
        expectedStatus: 400,
      },
      {
        testName: "BOOLEAN_EXPECTED for display='true'",
        omitField: null,
        overrideFields: { display: "true" }, // String instead of boolean
        expectedError: {
          message: "Boolean value expected",
          code: "BOOLEAN_EXPECTED",
        },
        expectedStatus: 400,
      },
    ];

    it.each(testCases)(
      "should throw error $testName",
      async ({ omitField, overrideFields, expectedError, expectedStatus }) => {
        const board = await generateBoards({}, true);
        const newBoard = await generateBoards({}, false);
        const { user: authUser } = await createUser();
        await createRoleWithPermissions(authUser.userId, ["board:update"], {
          roleName: "Board Patcher",
        });

        // Build the request body
        const requestBody: components["schemas"]["UpdateBoardRequestBody"] = {
          boardId: board.boardId,
          name: newBoard.name,
          url: newBoard.url,
          color: newBoard.color,
          view_voters: newBoard.view_voters,
          display: newBoard.display,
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
          .patch("/api/v1/boards")
          .set("Authorization", `Bearer ${authUser.authToken}`)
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

  it("should throw error 'BOARD_URL_EXISTS' for updating exiting board URL", async () => {
    const { user: authUser } = await createUser();
    const preExistingBoard = await generateBoards({}, true);
    const board = await generateBoards({}, true);

    await createRoleWithPermissions(authUser.userId, ["board:update"], {
      roleName: "Board Patcher",
    });

    const response = await supertest(app)
      .patch("/api/v1/boards")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        boardId: board.boardId,
        name: board.name,
        color: board.color,
        view_voters: board.view_voters,
        display: board.display,
        url: preExistingBoard.url,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("BOARD_URL_EXISTS");
  });

  function makeSlugCase(input: string, expected: string) {
    const base = faker.string.alphanumeric(8).toLowerCase();
    const exp = expected === "" ? base : `${base}-${expected}`;
    return {
      url: `${base} ${input}`,
      expected: exp,
    };
  }

  type BoardExpectation = Record<string, unknown>;

  type UpdateBoardCase = {
    description: string;
    body: Partial<components["schemas"]["UpdateBoardRequestBody"]>;
    /**
     * Omitted fields keep their current value, so the expectation can be
     * derived from the board generated for the test.
     */
    expected:
      | BoardExpectation
      | ((board: BoardInsertRecord) => BoardExpectation);
  };

  const updateBoardCases: UpdateBoardCase[] = [
    {
      description: "url missing",
      body: {
        name: `Board ${faker.string.alphanumeric(8)}`,
      },
      // Omitting `url` on PATCH keeps the board's existing URL. It does not
      // generate the `new-board-*` fallback that the create endpoint uses.
      expected: (board) => ({ url: board.url }),
    },
  ];

  it.each(updateBoardCases)(
    "should update a board with $description",
    async ({ body, expected }) => {
      const createBoard = await generateBoards({}, true);
      const { user: authUser } = await createUser();
      await createRoleWithPermissions(authUser.userId, ["board:update"], {
        roleName: "Board Patcher",
      });

      const res = await supertest(app)
        .patch("/api/v1/boards")
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          ...body,
          boardId: createBoard.boardId,
        });

      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.status).toBe(200);

      const updated = res.body.board;
      const expectedValues =
        typeof expected === "function" ? expected(createBoard) : expected;
      for (const [field, value] of Object.entries(expectedValues)) {
        if (value instanceof RegExp) {
          expect(updated[field]).toMatch(value);
        } else {
          expect(updated[field]).toBe(value);
        }
      }
    },
  );

  const slugUpdateCases = [
    makeSlugCase("feature-requests", "feature-requests"),
    makeSlugCase("Feature Requests", "feature-requests"),
    makeSlugCase("board name with spaces", "board-name-with-spaces"),
    makeSlugCase("board+with+plus", "board-with-plus"),
    makeSlugCase("board#with#hash", "board-with-hash"),
    makeSlugCase("a@@@@@@@@", "a"),
    makeSlugCase("बोर्ड", ""),
    makeSlugCase("😀️😈️", ""),
    makeSlugCase("...", ""),
    makeSlugCase("../...", ""),
    makeSlugCase("Hello World!!!", "hello-world"),
    makeSlugCase("  multiple   spaces  ", "multiple-spaces"),
    makeSlugCase("UPPERCASE-SLUG", "uppercase-slug"),
  ];

  it.each(slugUpdateCases)(
    "should update board url to '$url' → '$expected'",
    async ({ url, expected }) => {
      const board = await generateBoards({}, true);
      const { user: authUser } = await createUser();
      await createRoleWithPermissions(authUser.userId, ["board:update"], {
        roleName: "Board Patcher",
      });

      const response = await supertest(app)
        .patch("/api/v1/boards")
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          boardId: board.boardId,
          name: board.name,
          url,
          color: board.color,
          view_voters: board.view_voters,
          display: board.display,
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);

      const updated = response.body.board;
      expect(updated.boardId).toBe(board.boardId);
      expect(updated.url).toBe(expected);
    },
  );

  it("should UPDATE board", async () => {
    const board: BoardInsertRecord = await generateBoards({}, true);
    const newBoard: BoardInsertRecord = await generateBoards({}, false);
    const { user: authUser } = await createUser();

    await createRoleWithPermissions(authUser.userId, ["board:update"], {
      roleName: "Board Patcher",
    });

    const response = await supertest(app)
      .patch("/api/v1/boards")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        boardId: board.boardId,
        url: newBoard.url,
        name: newBoard.name,
        color: newBoard.color,
        view_voters: newBoard.view_voters,
        display: newBoard.display,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const responseBoard = response.body.board;
    expect(responseBoard.boardId).toBe(board.boardId);
    expect(responseBoard.url).toBe(newBoard.url.toLowerCase());
    expect(responseBoard.name).toBe(newBoard.name);
    expect(responseBoard.color).toBe(newBoard.color);
    expect(responseBoard.view_voters).toBe(newBoard.view_voters);
    expect(responseBoard.display).toBe(newBoard.display);
  });

  it("should trim leading dashes from the updated board url", async () => {
    const base = faker.string.alphanumeric(8).toLowerCase();
    const board = await generateBoards({}, true);
    const { user: authUser } = await createUser();

    await createRoleWithPermissions(authUser.userId, ["board:update"], {
      roleName: "Board Patcher",
    });

    const response = await supertest(app)
      .patch("/api/v1/boards")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        boardId: board.boardId,
        name: board.name,
        url: `---${base}`,
        color: board.color,
        view_voters: board.view_voters,
        display: board.display,
      });

    expect(response.status).toBe(200);
    expect(response.body.board.url).toBe(base);
  });

  it.each([
    { color: "0af", description: "lowercase with digits" },
    { color: "fff", description: "white" },
    { color: "000", description: "black" },
    { color: "f00", description: "red" },
    { color: "0f0", description: "green" },
    { color: "00f", description: "blue" },
    { color: "abc", description: "lowercase" },
    { color: "ABC", description: "uppercase" },
    { color: "AbC", description: "mixed case" },
  ])(
    "should update board with 3-character hex color: '$color' ($description)",
    async ({ color }) => {
      const { user: authUser } = await createUser({ isVerified: true });
      await createRoleWithPermissions(authUser.userId, ["board:update"], {
        roleName: "Board Patcher",
      });

      const board = await generateBoards({}, true);

      const response = await supertest(app)
        .patch("/api/v1/boards")
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          boardId: board.boardId,
          name: board.name,
          url: board.url,
          color,
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);
      expect(response.body.board.color).toBe(color);
    },
  );

  it.each([
    { color: "ffffff", description: "white" },
    { color: "000000", description: "black" },
    { color: "ff0000", description: "red" },
    { color: "00ff00", description: "green" },
    { color: "0000ff", description: "blue" },
    { color: "ff00ff", description: "magenta" },
    { color: "ABCDEF", description: "uppercase" },
    { color: "aBcDeF", description: "mixed case" },
  ])(
    "should update board with 6-character hex color: '$color' ($description)",
    async ({ color }) => {
      const { user: authUser } = await createUser({ isVerified: true });
      await createRoleWithPermissions(authUser.userId, ["board:update"], {
        roleName: "Board Patcher",
      });

      const board = await generateBoards({}, true);

      const response = await supertest(app)
        .patch("/api/v1/boards")
        .set("Authorization", `Bearer ${authUser.authToken}`)
        .send({
          boardId: board.boardId,
          name: board.name,
          url: board.url,
          color,
        });

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(200);
      expect(response.body.board.color).toBe(color);
    },
  );
});

// Delete boards by id
describe("DELETE /api/v1/boards", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw error 'NOT_ENOUGH_PERMISSION'", async () => {
    const board = await generateBoards({}, true);
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .delete(`/api/v1/boards/`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        boardId: board.boardId,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should delete the board", async () => {
    const board = await generateBoards({}, true);
    const { user: authUser } = await createUser();

    // assign "board:destroy" permission to user
    await createRoleWithPermissions(authUser.userId, ["board:destroy"], {
      roleName: "Board destroyer",
    });

    const response = await supertest(app)
      .delete(`/api/v1/boards/`)
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        boardId: board.boardId,
      });

    expect(response.status).toBe(204);
    expect(response.body.code).toBeUndefined();
  });
});

// Check if a boardUrl exists
describe("POST /api/v1/boards/check-slug", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('should throw error "INVALID_AUTH_HEADER"', async () => {
    const response = await supertest(app).post("/api/v1/boards/check-slug");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'INVALID_AUTH_HEADER_FORMAT'", async () => {
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .post("/api/v1/boards/check-slug")
      .set("Authorization", `Beare${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_AUTH_HEADER_FORMAT");
  });

  it("should throw error 'NOT_ENOUGH_PERMISSION'", async () => {
    const { user: authUser } = await createUser();

    const response = await supertest(app)
      .post("/api/v1/boards/check-slug")
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("NOT_ENOUGH_PERMISSION");
  });

  it("should throw error 'BOARD_URL_MISSING'", async () => {
    const { user: authUser } = await createUser();

    await createRoleWithPermissions(
      authUser.userId,
      ["board:create", "board:update"],
      {
        roleName: "Board contributor",
      },
    );

    const response = await supertest(app)
      .post("/api/v1/boards/check-slug")
      .set("Authorization", `Bearer ${authUser.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("BOARD_URL_MISSING");
  });

  it("should return '{ available: false}' for board url that already exists", async () => {
    const { user: authUser } = await createUser();

    await createRoleWithPermissions(
      authUser.userId,
      ["board:create", "board:update"],
      {
        roleName: "Board contributor",
      },
    );

    const board = await generateBoards({}, true);
    const response = await supertest(app)
      .post("/api/v1/boards/check-slug")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        url: board.url,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.available).toBeFalsy();
  });

  it.skip("should return '{ available: true}' for board url that doesn't exists", async () => {
    const { user: authUser } = await createUser();

    await createRoleWithPermissions(
      authUser.userId,
      ["board:create", "board:update"],
      {
        roleName: "Board contributor",
      },
    );

    const response = await supertest(app)
      .post("/api/v1/boards/check-slug")
      .set("Authorization", `Bearer ${authUser.authToken}`)
      .send({
        url: faker.food.dish(),
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.available).toBeTruthy();
  });
});
