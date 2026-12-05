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

// enable all CORS requests
app.use(cors());

// baseline rate limit for every API request
app.use("/api", rateLimit(apiRateLimiter));

// Register third-party integration routes before parsing req.body to JSON
const slackRawBody = express.raw({ type: () => true, limit: "512kb" });
app.use("/api/v1/integrations/slack/interactions", slackRawBody);
app.use("/api/v1/integrations/slack/commands", slackRawBody);

app.use(express.json());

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
