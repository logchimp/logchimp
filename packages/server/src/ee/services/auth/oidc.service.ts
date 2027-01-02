import { v4 as uuidv4 } from "uuid";
import * as oidc from "openid-client";

import { config } from "../../../utils/logchimpConfig";
import cache from "../../../cache";
import { dateToISOString, sanitizeHttpUrl } from "../../../helpers";
import {
  AuthenticationFailedError,
  EmailNotVerifiedError,
} from "../../../services/auth/errors";
import { OIDCAuthenticationFailedError } from "./errors";
import {
  OIDC_AUTHENTICATION_ERROR_CODES,
  type OIDCAuthenticationErrorCode,
  type OpenIDConnectUserIdentity,
} from "./types";
import type { components } from "@logchimp/api-ts-types";
import database from "../../../database";
import { getUserByEmail, getUserById } from "../../../repository/user";
import { AuthService } from "../../../services/auth/auth.service";

const OIDC_TRANSACTION_TTL = 300; // 5 minutes

type OIDCTransaction = {
  codeVerifier: string;
  nonce: string;
  state: string;
  redirect?: string;
};

export function sanitizeOIDCRedirectPath(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const redirect = value.trim();
  if (
    !redirect.startsWith("/") ||
    redirect.startsWith("//") ||
    redirect.includes("\\") ||
    // biome-ignore lint/suspicious/noControlCharactersInRegex: <explanation>
    /[\u0000-\u001F\u007F]/.test(redirect)
  ) {
    return undefined;
  }

  try {
    const resolved = new URL(redirect, "https://logchimp.local");
    if (resolved.origin !== "https://logchimp.local") {
      return undefined;
    }
  } catch {
    return undefined;
  }

  return redirect;
}

export function isOIDCAuthenticationErrorCode(
  value: string,
): value is OIDCAuthenticationErrorCode {
  return (OIDC_AUTHENTICATION_ERROR_CODES as readonly string[]).includes(value);
}

export class OIDCService {
  static readonly isEnabled = Boolean(
    config.oidcIssuer && config.oidcClientId && config.oidcClientSecret,
  );

  private async getConfiguration() {
    const issuer = new URL(config.oidcIssuer);

    return await oidc.discovery(
      issuer,
      config.oidcClientId,
      config.oidcClientSecret,
    );
  }

  async GetOrCreateOpenIDConnectUser({
    issuer,
    subject,
    name,
    email,
    emailVerified,
    picture,
  }: OpenIDConnectUserIdentity): Promise<
    components["schemas"]["CustomerItemInfo"]
  > {
    if (emailVerified !== true) {
      throw new EmailNotVerifiedError();
    }

    const getUserIdentity = await database("auth_identities")
      .select<{ userId: string }>("user_id as userId")
      .where({ provider: issuer, subject })
      .first();

    if (getUserIdentity) {
      const user = await getUserById(database, getUserIdentity.userId);
      if (!user) {
        throw new AuthenticationFailedError();
      }
      return {
        ...user,
        createdAt: dateToISOString(user.createdAt),
      };
    }

    // check if an existing email needs to be linked
    let user = await getUserByEmail(database, email);
    if (!user) {
      const authService = new AuthService();
      await authService.CreateUser(email, {
        user: {
          name,
          avatar: picture,
          isVerified: emailVerified,
        },
        options: {
          sendAccountVerificationEmail:
            typeof emailVerified === "boolean" ? !emailVerified : true,
        },
      });

      user = await getUserByEmail(database, email);
    }

    await database
      .insert({
        id: uuidv4(),
        user_id: user.userId,
        provider: issuer,
        subject,
        email,
        email_verified: emailVerified,
      })
      .into("auth_identities");

    return {
      ...user,
      createdAt: dateToISOString(user.createdAt),
    };
  }

  async CreateAuthorizationUrl(redirect?: string) {
    const oidcConfiguration = await this.getConfiguration();

    const redirectPath = sanitizeOIDCRedirectPath(redirect);

    const codeVerifier = oidc.randomPKCECodeVerifier();
    const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);

    const state = oidc.randomState();
    const nonce = oidc.randomNonce();

    const transaction: OIDCTransaction = {
      codeVerifier,
      nonce,
      state,
      ...(redirectPath ? { redirect: redirectPath } : {}),
    };

    await cache.set(
      `oidc:transaction:${state}`,
      JSON.stringify(transaction),
      "EX",
      OIDC_TRANSACTION_TTL,
    );

    const redirectURI = sanitizeHttpUrl(
      `${config.apiUrl}/api/v1/auth/oidc/callback`,
    );

    const authorizationUrl = oidc.buildAuthorizationUrl(oidcConfiguration, {
      redirect_uri: redirectURI,
      scope: "openid profile email",
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      state,
      nonce,
    });

    return {
      authorizationUrl,
    };
  }

  async VerifyCallback(
    currentUrl: URL,
    state: string,
  ): Promise<OpenIDConnectUserIdentity & { redirect?: string }> {
    const transactionCache = await cache.getdel(`oidc:transaction:${state}`);

    if (!transactionCache) {
      throw new AuthenticationFailedError();
    }

    const transaction = JSON.parse(transactionCache) as OIDCTransaction;

    const oidcConfiguration = await this.getConfiguration();

    let tokens: oidc.TokenEndpointResponse & oidc.TokenEndpointResponseHelpers;
    try {
      tokens = await oidc.authorizationCodeGrant(
        oidcConfiguration,
        currentUrl,
        {
          pkceCodeVerifier: transaction.codeVerifier,
          expectedState: transaction.state,
          expectedNonce: transaction.nonce,
          idTokenExpected: true,
        },
      );
    } catch (err) {
      if (err instanceof oidc.AuthorizationResponseError) {
        const rawCode = err.error ?? "";
        const code = isOIDCAuthenticationErrorCode(rawCode)
          ? rawCode
          : "authorization_failed";

        throw new OIDCAuthenticationFailedError(code, { cause: err });
      }

      throw err;
    }

    const claims = tokens.claims();

    if (!claims) {
      throw new AuthenticationFailedError();
    }

    const issuer = claims.iss;
    const subject = claims.sub;

    if (!issuer || !subject) {
      throw new AuthenticationFailedError();
    }

    const email =
      typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
    const emailVerified = claims.email_verified === true;

    if (!email) {
      throw new AuthenticationFailedError();
    }
    if (!emailVerified) {
      throw new EmailNotVerifiedError();
    }

    const identity: OpenIDConnectUserIdentity = {
      issuer,
      subject,
      name: typeof claims.name === "string" ? claims.name.trim() : "",
      email,
      emailVerified,
      picture: typeof claims.picture === "string" ? claims.picture : undefined,
    };

    const redirect = sanitizeOIDCRedirectPath(transaction.redirect);
    return redirect ? { ...identity, redirect } : identity;
  }
}
