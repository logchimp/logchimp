import type { Request, Response } from "express";
import type { components, operations } from "@logchimp/api-ts-types";
import * as v from "valibot";
import database from "../../../../database";
import { dateToISOString, validUUID, validUUIDs } from "../../../../helpers";
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";
import type { GetPostStatement } from "../../../../middlewares/postExists";
import { postsQueue } from "../../../worker/tasks/posts";
import xss from "xss";
import {
  bodySchema,
  type FilterPostResponseBody,
  querySchema as filterPostQuerySchema,
  schemaBodyErrorMap,
  schemaQueryErrorMap,
} from "../../../../controllers/post/filterPost";
import { BoardRepository } from "../../../repository/board";
import { RoadmapRepository } from "../../../repository/roadmap";
import { VoteRepository } from "../../../../repository/vote";
import { UserRepository } from "../../../../repository/user";
import { valkey } from "../../../../cache";
import {
  createPostEERequestBodySchema,
  updatePostEERequestBodySchema,
} from "./schema";
import { v4 as uuidv4 } from "uuid";
import { getVotes } from "../../../../services/votes/getVotes";
import { PostService } from "../../../../services/posts/post.service";
import { invalidateBoardCache } from "../../../services/boards/invalidateCache";

const userRepository = new UserRepository(database, valkey);
const boardRepository = new BoardRepository(database, valkey);
const roadmapRepository = new RoadmapRepository(database, valkey);
const voteRepository = new VoteRepository(database, valkey);

const filterPostBodySchema = v.object({
  ...bodySchema.entries,
  boardId: v.optional(
    v.pipe(
      v.array(v.string()),
      v.transform((value) => (Array.isArray(value) ? validUUIDs(value) : [])),
    ),
  ),
  roadmapId: v.optional(
    v.pipe(
      v.string(),
      v.transform((value) => validUUID(value)),
    ),
  ),
});

export async function filterPost(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["GetFilterPostRequestBody"],
    operations["filterPosts"]["parameters"]["query"]
  >,
  res: Response<FilterPostResponseBody>,
) {
  if (req.body?.page || req.body?.limit) {
    logger.warn(
      "Offset-based pagination is deprecated and will be removed in next major release. Please migrate to cursor pagination instead.",
    );
  }

  const query = v.safeParse(filterPostQuerySchema, req.query);
  if (!query.success) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid query parameters",
      errors: query.issues.map((issue) => ({
        field: v.getDotPath(issue),
        message: schemaQueryErrorMap[issue.message]
          ? schemaQueryErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  const body = v.safeParse(filterPostBodySchema, req.body);
  if (!body.success) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: body.issues.map((issue) => ({
        field: v.getDotPath(issue),
        message: schemaBodyErrorMap[issue.message]
          ? schemaBodyErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  const { page, limit, boardId, roadmapId, query: searchQuery } = body.output;
  const { first: _first, after, created } = query.output;

  const first = page ? (limit ?? _first) : _first;
  if (after && !validUUID(after)) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid cursor format",
    });
    return;
  }

  // @ts-expect-error
  const userId: string | undefined = req.user?.userId;

  const escapedQuery = (searchQuery || "").replace(/[\\%_]/g, "\\$&");

  try {
    const response = await buildPostsQuery({
      first,
      page,
      after,
      created,
      boardId: boardId || [],
      roadmapId,
      query: escapedQuery,
    });

    if (page && response.length === 0) {
      res.status(200).json({
        status: { code: 200, type: "success" },
        posts: [],
        results: [],
      });
      return;
    }

    const authorIds = new Set<string>();
    const boardIDs = new Set<string>();
    const roadmapIDs = new Set<string>();
    const voterIDs = new Set<string>();

    for (const post of response) {
      authorIds.add(post.userId);
      voterIDs.add(post.postId);
      if (post.boardId) {
        boardIDs.add(post.boardId);
      }
      if (post.roadmap_id) {
        roadmapIDs.add(post.roadmap_id);
      }
    }

    const [authors, boards, roadmaps, votes] = await Promise.all([
      userRepository.GetUserPublicInfo([...authorIds]),
      boardRepository.GetPublicBoardByIDs([...boardIDs]),
      roadmapRepository.GetPublicRoadmapByIDs([...roadmapIDs]),
      voteRepository.GetVotesByPostIDs([...voterIDs], userId),
    ]);

    // Enrich posts with board, roadmap, and votes
    const posts: components["schemas"]["Post"][] = [];
    for (const post of response) {
      const author = authors.find((author) => author.userId === post.userId);
      const board = boards.find((board) => board.boardId === post.boardId);
      const roadmap = roadmaps.find(
        (roadmap) => roadmap.id === post.roadmap_id,
      );
      const voters = votes.get(post.postId);

      post.userId = undefined;
      post.boardId = undefined;
      post.roadmap_id = undefined;

      posts.push({
        ...post,
        createdAt: dateToISOString(post.createdAt),
        updatedAt: dateToISOString(post.updatedAt),
        author: author,
        board: board ?? null,
        roadmap: roadmap ?? null,
        voters: voters,
      });
    }

    const postDataLength = posts.length;

    let startCursor: string | null = null;
    let endCursor: string | null = null;

    if (!page) {
      startCursor = postDataLength > 0 ? String(posts[0].postId) : null;
      endCursor =
        postDataLength > 0 ? String(posts[postDataLength - 1].postId) : null;
    }

    let totalCount: number | null = null;
    let totalPages: number | null = null;
    let currentPage = 1;
    let hasNextPage = false;

    if (!page) {
      const metadataResults = await getPostMetadata({
        after,
        query: escapedQuery,
        boardId,
        roadmapId,
        created,
      });
      if (metadataResults) {
        totalCount = metadataResults.totalCount;
        totalPages = Math.ceil(metadataResults.totalCount / first);
        hasNextPage = metadataResults.remainingResultsCount - first > 0;

        if (after) {
          const seenResults =
            totalCount - metadataResults.remainingResultsCount;
          currentPage = Math.floor(seenResults / first) + 1;
        }
      }
    }

    res.status(200).send({
      status: {
        code: 200,
        type: "success",
      },
      posts,
      results: posts,
      ...(page
        ? {}
        : {
            page_info: {
              count: postDataLength,
              current_page: currentPage,
              has_next_page: hasNextPage,
              end_cursor: endCursor,
              start_cursor: startCursor,
            },
            total_pages: totalPages,
            total_count: totalCount,
          }),
    });
  } catch (err) {
    logger.log({
      level: "error",
      message: err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}

async function buildPostsQuery({
  first,
  page,
  after,
  created,
  boardId,
  roadmapId,
  query = "",
}: {
  first: number;
  page?: number;
  after?: string;
  created: components["schemas"]["SortTypeEnum"];
  boardId: string[];
  roadmapId?: string | null;
  query?: string;
}) {
  let queryBuilder = database("posts").select(
    "postId",
    "title",
    "slug",
    "userId",
    "boardId",
    "roadmap_id",
    "contentMarkdown",
    "createdAt",
    "updatedAt",
  );

  // Apply filters
  if (query.length > 0) {
    queryBuilder = queryBuilder.where("title", "ILIKE", `%${query}%`);
  }
  if (boardId.length > 0) {
    queryBuilder = queryBuilder.whereIn("boardId", boardId);
  }
  if (roadmapId) {
    queryBuilder = queryBuilder.where("roadmap_id", roadmapId);
  }

  if (page) {
    queryBuilder = queryBuilder.offset(first * (page - 1));
  } else if (after) {
    // Fetch the cursor post's createdAt timestamp
    const cursorPost = await database("posts")
      .select("createdAt")
      .where("postId", "=", after)
      .first();

    if (cursorPost) {
      if (created === "DESC") {
        queryBuilder = queryBuilder.where((builder) => {
          builder
            .where("createdAt", "<", cursorPost.createdAt)
            .orWhere((subBuilder) => {
              subBuilder
                .where("createdAt", "=", cursorPost.createdAt)
                .where("postId", "<", after);
            });
        });
      } else {
        queryBuilder = queryBuilder.where((builder) => {
          builder
            .where("createdAt", ">", cursorPost.createdAt)
            .orWhere((subBuilder) => {
              subBuilder
                .where("createdAt", "=", cursorPost.createdAt)
                .where("postId", ">", after);
            });
        });
      }
    }
  }

  queryBuilder = queryBuilder
    .orderBy("createdAt", created)
    .orderBy("postId", created)
    .limit(first);

  return queryBuilder;
}

async function getPostMetadata({
  after,
  query = "",
  boardId = [] as string[],
  roadmapId,
  created = "DESC",
}: {
  after?: string;
  query?: string;
  boardId?: string[];
  roadmapId?: string | null;
  created?: "ASC" | "DESC";
}) {
  return database.transaction(async (trx) => {
    // Total count
    const totalCountQuery = trx("posts").count<{ count: string }>("* as count");

    if (query.length > 0) {
      totalCountQuery.where("title", "ILIKE", `%${query}%`);
    }
    if (boardId.length > 0) {
      totalCountQuery.whereIn("boardId", boardId);
    }
    if (roadmapId) {
      totalCountQuery.where("roadmap_id", roadmapId);
    }

    const totalCountResult = await totalCountQuery.first();

    // Remaining results after cursor
    let remainingQuery = trx("posts").as("next");

    if (query.length > 0) {
      remainingQuery = remainingQuery.where("title", "ILIKE", `%${query}%`);
    }
    if (boardId.length > 0) {
      remainingQuery = remainingQuery.whereIn("boardId", boardId);
    }
    if (roadmapId) {
      remainingQuery = remainingQuery.where("roadmap_id", roadmapId);
    }

    if (after) {
      const cursorPost = await trx("posts")
        .select("createdAt")
        .where("postId", "=", after)
        .first();

      if (cursorPost) {
        if (created === "DESC") {
          remainingQuery = remainingQuery.where((builder) => {
            builder
              .where("createdAt", "<", cursorPost.createdAt)
              .orWhere((subBuilder) => {
                subBuilder
                  .where("createdAt", "=", cursorPost.createdAt)
                  .where("postId", "<", after);
              });
          });
        } else {
          remainingQuery = remainingQuery.where((builder) => {
            builder
              .where("createdAt", ">", cursorPost.createdAt)
              .orWhere((subBuilder) => {
                subBuilder
                  .where("createdAt", "=", cursorPost.createdAt)
                  .where("postId", ">", after);
              });
          });
        }
      }
    }

    const remainingResult = await trx
      .count<{ count: string }>("* as count")
      .from(remainingQuery)
      .first();

    const totalCount = Number.parseInt(totalCountResult.count, 10);
    const remainingResultsCount = Number.parseInt(remainingResult.count, 10);

    return { totalCount, remainingResultsCount };
  });
}

type CreatePostResponseBody =
  | components["schemas"]["CreatePostResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

const createPostSchemaBodyErrorMap = {};

export async function createPost(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["CreatePostEERequestBody"]
  >,
  res: Response<CreatePostResponseBody>,
) {
  // @ts-expect-error
  const userId = req.user.userId;
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;

  const body = v.safeParse(createPostEERequestBodySchema, req.body);
  if (!body.success) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: body.issues.map((issue) => ({
        field: v.getDotPath(issue),
        message: createPostSchemaBodyErrorMap[issue.message]
          ? createPostSchemaBodyErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  const checkPermission = permissions.includes("post:create");
  if (!checkPermission) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  const postService = new PostService();

  const { title, description } = postService.titleDescriptionOverflow(
    body.output.title,
    body.output.contentMarkdown,
  );
  const { slug, slugId } = postService.generateSlug(title);

  try {
    const createPost = await database
      .insert({
        postId: uuidv4(),
        title,
        slug,
        slugId,
        contentMarkdown: description,
        userId,
        boardId: body.output.boardId,
      })
      .into("posts")
      .returning("*");

    const post = createPost[0];

    await database
      .insert({
        voteId: uuidv4(),
        userId,
        postId: post.postId,
      })
      .into("votes");

    try {
      await invalidateBoardCache([post.boardId]);
    } catch (error) {
      logger.error({
        message: "failed to invalidate board cache",
        error,
      });
    }

    res.status(201).send({
      post: {
        ...post,
        createdAt: dateToISOString(post.createdAt),
        updatedAt: dateToISOString(post.updatedAt),
      },
    });
  } catch (err) {
    logger.log({
      level: "error",
      message: err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}

type UpdatePostResponseBody =
  | components["schemas"]["UpdatePostResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

const updatePostSchemaBodyErrorMap = {
  POST_TITLE_MISSING: error.api.posts.titleMissing,
};

export async function updatePost(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["UpdatePostEERequestBody"]
  >,
  res: Response<UpdatePostResponseBody>,
) {
  // @ts-expect-error
  const userId = req.user.userId;
  // @ts-expect-error
  const permissions = req.user.permissions as Array<
    components["schemas"]["Permission"]
  >;
  // @ts-expect-error
  const postId = (req.post as GetPostStatement).postId;
  // @ts-expect-error
  const authorId = (req.post as GetPostStatement).userId;
  // @ts-expect-error
  const slugId = (req.post as GetPostStatement).slugId;
  // @ts-expect-error
  const currentBoardId = (req.post as GetPostStatement).boardId;
  // @ts-expect-error
  const currentRoadmapId = (req.post as GetPostStatement).roadmap_id;

  const checkPermission = permissions.includes("post:update");
  if (!checkPermission && userId !== authorId) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  const body = v.safeParse(updatePostEERequestBodySchema, req.body);
  if (!body.success) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: body.issues.map((issue) => ({
        field: v.getDotPath(issue),
        message: updatePostSchemaBodyErrorMap[issue.message]
          ? updatePostSchemaBodyErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  const hasBoardId = Object.hasOwn(body.output, "boardId");
  const newBoardId = hasBoardId ? validUUID(req.body.boardId) : undefined;
  const boardChanged = hasBoardId && newBoardId !== currentBoardId;

  const hasRoadmapId = Object.hasOwn(body.output, "roadmapId");
  const newRoadmapId = hasRoadmapId ? validUUID(req.body.roadmapId) : undefined;
  const roadmapChanged = hasRoadmapId && newRoadmapId !== currentRoadmapId;

  // @ts-expect-error
  const subscription = req?.subscription;
  if ((boardChanged || roadmapChanged) && !(subscription?.hierarchy >= 1)) {
    res.status(403).send({
      message: error.middleware.license.higherPlan,
      code: "LICENSE_INSUFFICIENT_TIER",
    });
    return;
  }

  const boardPermission = newBoardId ? "board:assign" : "board:unassign";
  const roadmapPermission = newRoadmapId
    ? "roadmap:assign"
    : "roadmap:unassign";

  if (
    (boardChanged && !permissions.includes(boardPermission)) ||
    (roadmapChanged && !permissions.includes(roadmapPermission))
  ) {
    res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
    return;
  }

  const { title: rawTitle, contentMarkdown: rawContentMarkdown } = body.output;
  const title = xss((String(rawTitle) || "").trim());
  const contentMarkdown = xss(String(rawContentMarkdown || "").trim()) || null;

  const postService = new PostService();
  const { slug } = postService.generateSlug(title, slugId);

  try {
    const posts = await database
      .update({
        title,
        slug,
        contentMarkdown,
        ...(boardChanged ? { boardId: newBoardId } : {}),
        ...(roadmapChanged ? { roadmap_id: newRoadmapId } : {}),
        updatedAt: new Date().toJSON(),
      })
      .from("posts")
      .where({
        postId,
      })
      .returning("*");

    if (
      // NOTE: Skip notifying users if roadmap is removed/empty
      newRoadmapId &&
      body.output.roadmap?.notifyVoters &&
      currentRoadmapId !== newRoadmapId
    ) {
      try {
        const roadmap = await roadmapRepository.GetById(newRoadmapId);

        if (roadmap) {
          await postsQueue.postRoadmapChangeEvent({
            postId,
            roadmapId: roadmap.id,
            postTitle: title,
            postSlug: slug,
            postDescription: contentMarkdown || "",
            roadmapTitle: roadmap.name,
            roadmapColor: roadmap.color,
          });
        }
      } catch (err) {
        logger.log({
          level: "error",
          message: err,
        });
      }
    }

    if (boardChanged) {
      await invalidateBoardCache([currentBoardId, newBoardId]);
    }

    const post = posts[0];
    res.status(200).send({
      post: {
        ...post,
        createdAt: dateToISOString(post.createdAt),
        updatedAt: dateToISOString(post.updatedAt),
      },
    });
  } catch (err) {
    logger.log({
      level: "error",
      message: err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}

type PostBySlugResponseBody =
  | components["schemas"]["GetPostBySlugResponseBody"]
  | components["schemas"]["GenericAPIErrorResponseBody"];

export async function postBySlug(
  req: Request<
    unknown,
    unknown,
    components["schemas"]["GetPostBySlugRequestBody"]
  >,
  res: Response<PostBySlugResponseBody>,
) {
  // @ts-expect-error
  const post = req.post;
  // @ts-expect-error
  const userId: string | undefined = req.user?.userId;

  try {
    const author = await database
      .select("userId", "name", "username", "avatar")
      .from("users")
      .where({
        userId: post.userId,
      })
      .first();

    const voters = await getVotes(post.postId, userId);

    const board = await database
      .select("boardId", "name", "url", "color", "createdAt")
      .from("boards")
      .where({
        boardId: post.boardId,
      })
      .first();

    const roadmap = await database
      .select("id", "name", "url", "color")
      .from("roadmaps")
      .where({
        id: post.roadmap_id,
      })
      .first();

    post.boardId = undefined;
    post.userId = undefined;
    post.roadmap_id = undefined;

    res.status(200).send({
      post: {
        board,
        author,
        roadmap,
        ...post,
        voters,
      },
    });
  } catch (err) {
    logger.log({
      level: "error",
      message: err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}
