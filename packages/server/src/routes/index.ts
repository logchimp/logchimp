// modules
import express from "express";

// v1 APIs
import type { Edition } from "../types";
import { buildV1Router } from "./v1";

export async function buildRoutes(edition: Edition): Promise<express.Router> {
  const router = express.Router();

  router.get("/api", (_, res) => {
    res.send("👍");
  });

  // v1 APIs
  router.use(await buildV1Router(edition));

  return router;
}
