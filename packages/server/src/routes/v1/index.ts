import express from "express";

import type { Edition } from "../../types";

import auth from "./auth";
import me from "./me";
import posts from "./posts";
import votes from "./votes";
import users from "./users";
import settings from "./settings";

/**
 * Build a fresh v1 router for the given edition.
 *
 * - `ce`: community routes (`auth`, `posts`, `settings`)
 * - `ee`: enterprise routes. Throws if the EE module cannot be loaded, so the
 *   caller decides whether to fall back to `ce`.
 */
export async function buildV1Router(edition: Edition): Promise<express.Router> {
  const router = express.Router();

  router.use("/api/v1", me, votes, users);

  if (edition === "ee") {
    const eeRouter = (await import("../../ee/routes/v1")).default;
    router.use("/api/v1", eeRouter);
  } else {
    router.use("/api/v1", auth, posts, settings);
  }

  return router;
}
