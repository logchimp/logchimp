// Set the default environment to be `development`
process.env.NODE_ENV = process.env.NODE_ENV || "development";

import type { Request, Response, NextFunction } from "express";
import express from "express";
import cors from "cors";

import routes from "./routes";
import { config } from "./utils/logchimpConfig";
import { rateLimit } from "./middlewares/rateLimit";
import { apiRateLimiter } from "./services/rateLimit/limiters";

const app = express();
app.disable("x-powered-by");

if (config.trustProxy === true) {
  app.set("trust proxy", 1);
}

const rawBytesEndpoint = new Set([]);
const jsonParser = express.json();
app.use(
  (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ): void => {
    if (rawBytesEndpoint.has(req.originalUrl)) {
      next();
    } else {
      jsonParser(req, res, next);
    }
  },
);

// enable all CORS requests
app.use(cors());

// baseline rate limit for every API request
app.use("/api", rateLimit(apiRateLimiter));

// import all routes
app.use(routes);

app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof URIError) {
    res.status(400).send({
      message: "bad URL",
      code: "DECODE_URI_ERROR",
    });
    return;
  }
  next();
});

export default app;
