import type { Request, Response } from "express";
import type {
  IApiErrorResponse,
  IFilterPostRequestBody,
  IFilterPostResponseBody,
  IPost,
} from "@logchimp/types";
import database from "../../database";

// services
import { getVotes } from "../../services/votes/getVotes";

// utils
import { parseAndValidateLimit, parseAndValidatePage } from "../../helpers";
import logger from "../../utils/logger";
import error from "../../errorResponse.json";
import { GET_POSTS_FILTER_COUNT } from "../../constants";
import { getUserPublicInfo } from "../../services/users/getUsers";

export type FilterPostResponseBody =
  | IFilterPostResponseBody
  | IApiErrorResponse;

export async function filterPost(
  req: Request<unknown, unknown, IFilterPostRequestBody>,
  res: Response<FilterPostResponseBody>,
) {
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
      created,
      limit,
      offset: (page - 1) * limit,
    });

    const posts: IPost[] = [];

    for (let i = 0; i < response.length; i++) {
      const postId = response[i].postId;

      try {
        const voters = await getVotes(postId, userId);
        const author = await getUserPublicInfo(response[i].userId);

        response[i].userId = undefined;

        posts.push({
          ...response[i],
          author,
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
  contentMarkdown: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface IGetPostArguments {
  created?: "ASC" | "DESC";
  limit: number;
  offset: number;
}

function getPostsQuery({ created, limit, offset }: IGetPostArguments) {
  const query = database
    .select<Array<IGetPostDatabaseResponse>>(
      "postId",
      "title",
      "slug",
      "userId",
      "contentMarkdown",
      "createdAt",
      "updatedAt",
    )
    .from("posts")
    .orderBy("createdAt", created)
    .limit(limit)
    .offset(offset);

  return query;
}
