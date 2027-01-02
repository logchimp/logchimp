import type { Request, Response } from "express";
import type { components } from "@logchimp/api-ts-types";
import { config } from "../../../utils/logchimpConfig";
import { OIDCService } from "../../services/auth/oidc.service";
import { AuthService } from "../../../services/auth/auth.service";
import {
  AuthenticationFailedError,
  EmailNotVerifiedError,
} from "../../../services/auth/errors";
import { OIDCAuthenticationFailedError } from "../../services/auth/errors";
import logger from "../../../utils/logger";
import { domainBlacklistManager } from "../../services/auth/auth.service";
import error from "../../../errorResponse.json";
import {
  computePermissions,
  getUserInfoWithRoles,
} from "../../../middlewares/auth/helpers";

const oidcService = new OIDCService();
const authService = new AuthService();

type OIDCLoginResponse = components["schemas"]["GenericAPIErrorResponseBody"];

export async function OIDCLogin(
  req: Request,
  res: Response<OIDCLoginResponse>,
) {
  if (!OIDCService.isEnabled) {
    res.status(403).send({
      message: error.middleware.auth.accessDenied,
      code: "ACCESS_DENIED",
    });
    return;
  }

  try {
    const redirectParam = req.query.redirect;
    const redirect =
      typeof redirectParam === "string" ? redirectParam : undefined;
    const { authorizationUrl } =
      await oidcService.CreateAuthorizationUrl(redirect);

    res.redirect(authorizationUrl.href);
  } catch (err) {
    logger.error({
      message: "Failed to start OIDC authentication.",
      err,
    });

    res.status(500).send({
      message: error.general.serverError,
      code: "SERVER_ERROR",
    });
  }
}

type OIDCLoginCallbackResponse =
  components["schemas"]["GenericAPIErrorResponseBody"];

export async function OIDCLoginCallback(
  req: Request,
  res: Response<OIDCLoginCallbackResponse>,
) {
  if (!OIDCService.isEnabled) {
    res.status(403).send({
      message: error.middleware.auth.accessDenied,
      code: "ACCESS_DENIED",
    });
    return;
  }

  const redirectURI = new URL(`${config.webUrl}/oauth/logchimp`);

  const stateParam = req.query.state;
  const oidcState = typeof stateParam === "string" ? stateParam.trim() : "";
  if (!oidcState) {
    redirectURI.searchParams.set("error", "invalid_state");
    res.redirect(redirectURI.toString());
    return;
  }

  const currentUrl = new URL(config.apiUrl + req.originalUrl);

  try {
    let user: components["schemas"]["CustomerItemInfo"];
    let redirectTarget: string | undefined;
    try {
      const identity = await oidcService.VerifyCallback(currentUrl, oidcState);
      redirectTarget = identity.redirect;

      if (domainBlacklistManager.isBlacklisted(identity.email)) {
        redirectURI.searchParams.set("error", "email_domain_blacklisted");
        redirectURI.searchParams.set(
          "error_description",
          error.api.authentication.emailDomainBlacklisted,
        );
        res.redirect(redirectURI.toString());
        return;
      }

      user = await oidcService.GetOrCreateOpenIDConnectUser(identity);
    } catch (err) {
      if (err instanceof OIDCAuthenticationFailedError) {
        redirectURI.searchParams.set("error", err.code);
        res.redirect(redirectURI.toString());
        return;
      }
      if (err instanceof EmailNotVerifiedError) {
        redirectURI.searchParams.set("error", "email_not_verified");
        res.redirect(redirectURI.toString());
        return;
      }
      throw err;
    }

    if (user.isBlocked) {
      res.status(403).send({
        message: error.middleware.user.userBlocked,
        code: "USER_BLOCK",
      });
      return;
    }

    const getUserWithRoles = await getUserInfoWithRoles(user.userId);
    const permissions = await computePermissions(getUserWithRoles);

    const hasPermissions = Array.isArray(permissions) && permissions.length > 0;
    if (!hasPermissions) {
      res.status(403).send({
        message: error.middleware.auth.accessDenied,
        code: "ACCESS_DENIED",
      });
      return;
    }

    const authToken = authService.generateUserAuthToken(
      user.userId,
      user.email,
    );

    const webURL = new URL(config.webUrl);
    res.cookie("lc-auth-token", authToken, {
      domain: webURL.hostname,
      secure: true,
      // 10 minutes
      path: "/oauth/logchimp",
      maxAge: 1000 * 60 * 10,
      sameSite: "none",
    });

    if (redirectTarget) {
      redirectURI.searchParams.set("redirect", redirectTarget);
    }

    res.redirect(redirectURI.toString());
  } catch (err) {
    if (err instanceof AuthenticationFailedError) {
      redirectURI.searchParams.set("error", "not_allowed");
      res.redirect(redirectURI.toString());
      return;
    }

    logger.error({
      message: "Failed to authenticate using OpenID Connect",
      error: err,
    });

    res.status(500).send({
      message: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
    });
  }
}
