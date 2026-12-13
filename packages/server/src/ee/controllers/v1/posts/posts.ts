import type { Request, Response } from "express";
import type {
  IApiErrorResponse,
  IApiValidationErrorResponse,
  ICreatePostRequestBody,
  ICreatePostResponseBody,
  IFilterPostRequestBody,
  IGetPostBySlugRequestBody,
  IGetPostBySlugResponseBody,
  IPost,
  IUpdatePostRequestBody,
  TPermission,
  TUpdatePostResponseBody,
} from "@logchimp/types";
import xss from "xss";
import { v4 as uuidv4 } from "uuid";

import {
  generateNanoID as nanoid,
  parseAndValidateLimit,
  parseAndValidatePage,
  validUUID,
  validUUIDs,
} from "../../../../helpers";
import {
  GET_POSTS_FILTER_COUNT,
  POST_TITLE_MAX_LENGTH,
} from "../../../../constants";
import { getBoardById } from "../../../services/boards/getBoardById";
import { getVotes } from "../../../../services/votes/getVotes";
import database from "../../../../database";
import { getUserPublicInfo } from "../../../../services/users/getUsers";
import logger from "../../../../utils/logger";
import error from "../../../../errorResponse.json";
import type { FilterPostResponseBody } from "../../../../controllers/post/filterPost";
import * as v from "valibot";
import {
  createPostEERequestBodySchema,
  updatePostEERequestBodySchema,
} from "./schema";

export async function filterPost(
  req: Request<unknown, unknown, IFilterPostRequestBody>,
  res: Response<FilterPostResponseBody>,
) {
  const boardId = validUUIDs(req.body.boardId || []);
  const roadmapId = validUUID(req.body.roadmapId);
  /**
   * top, latest, oldest, trending
   */
  const created = req.body.created || "DESC";
  const limit = parseAndValidateLimit(req.body?.limit, GET_POSTS_FILTER_COUNT);
  const page = parseAndValidatePage(req.body?.page);

  // @ts-expect-error
  const userId: string | undefined = req.user?.userId;

  try {
    const response = await getPostsQuery({
      boardId,
      roadmapId,
      created,
      limit,
      offset: (page - 1) * limit,
    });

    const posts: IPost[] = [];

    for (let i = 0; i < response.length; i++) {
      const postId = response[i].postId;
      const boardId = response[i].boardId;
      const roadmapId = response[i].roadmap_id;

      try {
        const board = await getBoardById(boardId);
        const voters = await getVotes(postId, userId);
        const roadmap = await database
          .select<{
            id: string;
            name: string;
            url: string;
            color: string;
          }>("id", "name", "url", "color")
          .from("roadmaps")
          .where({
            id: roadmapId,
          })
          .first();
        const author = await getUserPublicInfo(response[i].userId);

        response[i].boardId = undefined;
        response[i].roadmap_id = undefined;
        response[i].userId = undefined;

        posts.push({
          ...response[i],
          author,
          board,
          roadmap,
          voters,
        });
      } catch (err) {
        logger.log({
          level: "error",
          message: err,
        });
      }
    }

    res.status(200).send({ posts });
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

interface IGetPostDatabaseResponse {
  postId: string;
  title: string;
  slug: string;
  userId: string;
  boardId: string | null;
  roadmap_id: string | null;
  contentMarkdown: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface IGetPostArguments {
  boardId: string[];
  roadmapId?: string;
  created?: "ASC" | "DESC";
  limit: number;
  offset: number;
}

function getPostsQuery({
  boardId,
  roadmapId,
  created,
  limit,
  offset,
}: IGetPostArguments) {
  const query = database
    .select<Array<IGetPostDatabaseResponse>>(
      "postId",
      "title",
      "slug",
      "userId",
      "boardId",
      "roadmap_id",
      "contentMarkdown",
      "createdAt",
      "updatedAt",
    )
    .from("posts")
    .orderBy("createdAt", created)
    .limit(limit)
    .offset(offset);

  if (boardId.length > 0) {
    query.whereIn("boardId", boardId);
  }
  if (roadmapId) {
    query.where("roadmap_id", roadmapId);
  }

  return query;
}

type CreatePostResponseBody =
  | ICreatePostResponseBody
  | IApiErrorResponse
  | IApiValidationErrorResponse;

const createPostSchemaBodyErrorMap = {};

export async function create(
  req: Request<unknown, unknown, ICreatePostRequestBody>,
  res: Response<CreatePostResponseBody>,
) {
  // @ts-expect-error
  const userId = req.user.userId;
  // @ts-expect-error
  const permissions = req.user.permissions as TPermission[];

  const body = v.safeParse(createPostEERequestBodySchema, req.body);
  if (!body.success) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: body.issues.map((issue) => ({
        ...issue,
        message: createPostSchemaBodyErrorMap[issue.message]
          ? createPostSchemaBodyErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
    return;
  }

  let title = body.output.title;
  let contentMarkdown = body.output.contentMarkdown;

  if (title.length > POST_TITLE_MAX_LENGTH) {
    const exceedingText = title.slice(POST_TITLE_MAX_LENGTH - 3);
    title = `${title.slice(0, POST_TITLE_MAX_LENGTH - 3)}...`;

    contentMarkdown = `...${exceedingText}${contentMarkdown ? `\n\n${contentMarkdown}` : ""}`;
  }

  const checkPermission = permissions.includes("post:create");
  if (!checkPermission) {
    return res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
  }

  // generate slug unique identification
  const slugId = nanoid(20);

  const slug = `${title
    .replace(/[^\w\s]/gi, "")
    .replace(/\s\s+/gi, " ")
    .toLowerCase()
    .split(" ")
    .join("-")}-${slugId}`;

  try {
    const createPost = await database
      .insert({
        postId: uuidv4(),
        title,
        slug,
        slugId,
        contentMarkdown,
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

    res.status(201).send({
      post,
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

type UpdatePostResponseBody = TUpdatePostResponseBody | IApiErrorResponse;

const schemaBodyErrorMap = {
  POST_TITLE_MISSING: error.api.posts.titleMissing,
};

export async function updatePost(
  req: Request<unknown, unknown, IUpdatePostRequestBody>,
  res: Response<UpdatePostResponseBody>,
) {
  // @ts-expect-error
  const userId = req.user.userId;
  // @ts-expect-error
  const permissions = req.user.permissions as TPermission[];
  // @ts-expect-error
  const postId = req.post.postId;
  // @ts-expect-error
  const authorId = req.post.userId;
  // @ts-expect-error
  const slugId = req.post.slugId;

  const checkPermission = permissions.includes("post:update");
  if (!checkPermission && userId !== authorId) {
    return res.status(403).send({
      message: error.api.roles.notEnoughPermission,
      code: "NOT_ENOUGH_PERMISSION",
    });
  }

  const body = v.safeParse(updatePostEERequestBodySchema, req.body);
  if (!body.success) {
    return res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid body parameters",
      errors: body.issues.map((issue) => ({
        ...issue,
        message: schemaBodyErrorMap[issue.message]
          ? schemaBodyErrorMap[issue.message]
          : undefined,
        code: issue.message,
      })),
    });
  }

  const { title: rawTitle, contentMarkdown: rawContentMarkdown } = body.output;
  const title = xss((String(rawTitle) || "").trim());
  const contentMarkdown = xss(String(rawContentMarkdown || "").trim()) || null;
  const boardId = validUUID(body.output.boardId);
  const roadmapId = validUUID(body.output.roadmapId);

  const slug = `${title
    .replace(/[^\w\s]/gi, "")
    .replace(/\s\s+/gi, " ")
    .toLowerCase()
    .split(" ")
    .join("-")}-${slugId}`;

  try {
    const posts = await database
      .update({
        title,
        slug,
        contentMarkdown,
        boardId,
        roadmap_id: roadmapId,
        updatedAt: new Date().toJSON(),
      })
      .from("posts")
      .where({
        postId,
      })
      .returning("*");

    const post = posts[0];

    res.status(200).send({ post });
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

type PostBySlugResponseBody = IGetPostBySlugResponseBody | IApiErrorResponse;

export async function postBySlug(
  req: Request<unknown, unknown, IGetPostBySlugRequestBody>,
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
