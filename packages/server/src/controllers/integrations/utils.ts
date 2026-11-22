import type { Request } from "express";

// request body as received from Slack, available after `verifySlackRequest`. */
export function getSlackRawBody(req: Request): string {
  return Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
}
