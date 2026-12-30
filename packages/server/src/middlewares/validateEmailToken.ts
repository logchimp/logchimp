import jwt, { type JwtPayload } from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";

// database
import database from "../database";

// utils
import logger from "../utils/logger";
import { configManager } from "../utils/logchimpConfig";
import { digestToken } from "../services/token.service";
import error from "../errorResponse.json";
import type {
  IPasswordResetJwtPayload,
  IVerifyEmailJwtPayload,
  TEmailVerification,
} from "../types";

const config = configManager.getConfig();

type RequestBody =
  | components["schemas"]["ValidateEmailVerificationTokenRequestBody"]
  | components["schemas"]["SetNewPasswordRequestBody"];
type ResponseBody = components["schemas"]["GenericAPIErrorResponseBody"];

type EmailTokenType = "emailVerification" | "resetPassword";

export function validateEmailToken(expectedType: EmailTokenType) {
  return async function validateEmailTokenMiddleware(
    req: Request<unknown, unknown, RequestBody>,
    res: Response<ResponseBody>,
    next: NextFunction,
  ) {
    const token = req.body.token;

    if (!token) {
      res.status(400).send({
        message: "Invalid body parameters",
        code: "VALIDATION_ERROR",
        errors: [
          {
            field: "token",
            message: error.api.emailVerify.tokenMissing,
            code: "MISSING_TOKEN",
          },
        ],
      });
      return;
    }

    try {
      // validate JWT token
      const decoded = jwt.verify(token, config.secretKey) as JwtPayload &
        (IVerifyEmailJwtPayload | IPasswordResetJwtPayload);

      if (decoded.type !== expectedType) {
        res.status(400).send({
          message: error.api.emailVerify.invalidToken,
          code: "INVALID_TOKEN",
        });
        return;
      }

      // Reset rows hold a digest. Rows written before the change hold the raw JWT.
      const storedTokens =
        expectedType === "resetPassword"
          ? [digestToken(token), token]
          : [token];
      const emailToken = await database<TEmailVerification>(expectedType)
        .select()
        .whereIn("token", storedTokens)
        .first();

      if (!emailToken) {
        res.status(404).send({
          message: error.api.emailVerify.invalidToken,
          code: "INVALID_TOKEN",
        });
        return;
      }

      // @ts-expect-error
      req.email = emailToken.email;
      // @ts-expect-error
      req.token = emailToken;
      next();
    } catch (err) {
      logger.error({
        message: err,
      });

      if (
        err.name === "TokenExpiredError" ||
        err.name === "JsonWebTokenError"
      ) {
        res.status(401).send({
          message: error.middleware.auth.invalidToken,
          code: "INVALID_TOKEN",
        });
      } else {
        res.status(500).send({
          message: error.general.serverError,
          code: "SERVER_ERROR",
        });
      }
    }
  };
}
