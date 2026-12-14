import type { NextFunction, Request, Response } from "express";
import error from "../../errorResponse.json";
import { validEmail } from "../../helpers";
import { domainBlacklistManager } from "../services/auth/auth.service";

export type DomainBlacklistEmailSource = "body" | "authUser" | "emailToken";

type DomainBlacklistRequest = Request & {
  email?: unknown;
  user?: {
    email?: unknown;
  };
};

const emailSources: Record<
  DomainBlacklistEmailSource,
  (req: DomainBlacklistRequest) => unknown
> = {
  body: (req) => req.body?.email,
  authUser: (req) => req.user?.email,
  emailToken: (req) => req.email,
};

export function domainBlacklist(source: DomainBlacklistEmailSource) {
  return function domainBlacklistMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const rawEmail = emailSources[source](req as DomainBlacklistRequest);
    const email = (typeof rawEmail === "string" ? rawEmail : "")
      .trim()
      .toLowerCase();

    if (!validEmail(email)) {
      res.status(400).json({
        message: error.api.authentication.invalidEmail,
        code: "EMAIL_INVALID",
      });
      return;
    }

    if (domainBlacklistManager.isBlacklisted(email)) {
      res.status(403).send({
        message: error.api.authentication.emailDomainBlacklisted,
        code: "EMAIL_DOMAIN_BLACKLISTED",
      });
      return;
    }

    next();
  };
}
