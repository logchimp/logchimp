import type { Knex } from "knex";
import { v4 as uuidv4 } from "uuid";

import type { TablePosts } from "../dbTypes";

export type PostSource = "slack";

type CreatePostWithVoteArgs = {
  userId: string;
  title: string;
  slug: string;
  slugId: string;
  contentMarkdown: string | null;
  /** Where the post came from. Omit for posts made in LogChimp itself. */
  source?: PostSource | null;
};

export class PostRepository {
  createPostWithVote(
    db: Knex,
    args: CreatePostWithVoteArgs,
  ): Promise<TablePosts> {
    const run = async (trx: Knex) => {
      const [post] = await trx("posts")
        .insert({
          postId: uuidv4(),
          title: args.title,
          slug: args.slug,
          slugId: args.slugId,
          contentMarkdown: args.contentMarkdown,
          userId: args.userId,
          source: args.source ?? null,
        })
        .returning("*");

      await trx("votes").insert({
        voteId: uuidv4(),
        userId: args.userId,
        postId: post.postId,
      });

      return post as TablePosts;
    };

    return db.isTransaction ? run(db) : db.transaction(run);
  }
}
