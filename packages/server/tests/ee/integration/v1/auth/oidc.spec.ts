import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import supertest from "supertest";
import { v4 as uuid } from "uuid";
import * as oidc from "openid-client";
import app from "../../../utils/app";
import database from "../../../../../src/database";
import { config } from "../../../../../src/utils/logchimpConfig";
import { verifyToken } from "../../../../../src/services/token.service";
import { OIDCService } from "../../../../../src/ee/services/auth/oidc.service";
import { createUser } from "../../../../utils/seed/user";
import { removeRoleFromUserId } from "../../../../utils/roles";
import { licenseService } from "../../../../../src/ee/do-not-remove/services/LicenseService";
import { mailWorker } from "../../../../../src/worker/handler/mail";
import { mailQueue } from "../../../../../src/worker/tasks/mail";
import logger from "../../../../../src/utils/logger";
import { ENTERPRISE_LICENSE } from "../../../utils";

const cacheStore = vi.hoisted(() => new Map<string, string>());

vi.mock("openid-client", () => {
  class AuthorizationResponseError extends Error {
    error?: string;

    constructor(error?: string) {
      super(error ?? "authorization error");
      this.name = "AuthorizationResponseError";
      this.error = error;
    }
  }

  return {
    AuthorizationResponseError,
    authorizationCodeGrant: vi.fn(),
    buildAuthorizationUrl: vi.fn(),
    calculatePKCECodeChallenge: vi.fn(),
    discovery: vi.fn().mockResolvedValue({}),
    randomNonce: vi.fn(),
    randomPKCECodeVerifier: vi.fn(),
    randomState: vi.fn(),
  };
});

vi.mock("../../../../../src/cache", () => ({
  default: {
    getdel: vi.fn((key: string) => {
      const value = cacheStore.get(key) ?? null;
      cacheStore.delete(key);
      return Promise.resolve(value);
    }),
    set: vi.fn((key: string, value: string) => {
      cacheStore.set(key, value);
      return Promise.resolve("OK");
    }),
  },
  isActive: false,
  valkey: null,
}));

const OIDC_ISSUER = process.env.LOGCHIMP_OIDC_ISSUER;
const OIDC_LOGIN_PATH = "/api/v1/auth/oidc/login";
const OIDC_CALLBACK_PATH = "/api/v1/auth/oidc/callback";
const ALLOWED_EMAIL_DOMAIN = "oidc-allowed.test";

function generateEmail() {
  return `oidc-${uuid()}@${ALLOWED_EMAIL_DOMAIN}`;
}

async function requestOIDCCallback(
  claimsOverrides: Record<string, unknown> = {},
  redirect?: string,
) {
  const state = `state-${uuid()}`;
  const claims = {
    iss: OIDC_ISSUER,
    sub: `subject-${uuid()}`,
    email: generateEmail(),
    email_verified: true,
    name: "OIDC Test User",
    ...claimsOverrides,
  };

  vi.mocked(oidc.authorizationCodeGrant).mockResolvedValue({
    claims: () => claims,
  } as unknown as Awaited<ReturnType<typeof oidc.authorizationCodeGrant>>);

  cacheStore.set(
    `oidc:transaction:${state}`,
    JSON.stringify({
      codeVerifier: "test-code-verifier",
      nonce: "test-nonce",
      state,
      ...(redirect ? { redirect } : {}),
    }),
  );

  const response = await supertest(app)
    .get(OIDC_CALLBACK_PATH)
    .query({ code: "test-authorization-code", state });

  return { claims, response, state };
}

function expectOIDCRedirect(
  response: { status: number; headers: { location?: string } },
  expectedError?: string,
) {
  expect(response.status).toBe(302);

  const location = new URL(response.headers.location ?? "");
  const expectedRedirect = new URL(`${config.webUrl}/oauth/logchimp`);

  expect(location.origin).toBe(expectedRedirect.origin);
  expect(location.pathname).toBe(expectedRedirect.pathname);
  expect(location.searchParams.get("error")).toBe(expectedError ?? null);
}

function extractAuthToken(setCookie: unknown): string | undefined {
  if (!Array.isArray(setCookie)) return undefined;

  const cookie = setCookie.find(
    (value): value is string =>
      typeof value === "string" && value.startsWith("lc-auth-token="),
  );
  if (!cookie) return undefined;

  return cookie.split(";")[0].slice("lc-auth-token=".length);
}

async function linkAuthIdentity({
  userId,
  subject,
  email,
}: {
  userId: string;
  subject: string;
  email: string;
}) {
  await database("auth_identities").insert({
    id: uuid(),
    user_id: userId,
    provider: OIDC_ISSUER,
    subject,
    email,
    email_verified: true,
  });
}

describe("GET /api/v1/auth/oidc/login", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(() => {
    cacheStore.clear();
    vi.mocked(oidc.discovery).mockResolvedValue({} as never);
    vi.mocked(oidc.authorizationCodeGrant).mockReset();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should redirect to the OIDC provider and store the transaction", async () => {
    const state = `state-${uuid()}`;
    const nonce = `nonce-${uuid()}`;
    const codeVerifier = `verifier-${uuid()}`;
    const codeChallenge = `challenge-${uuid()}`;
    const authorizationUrl = new URL(
      `${OIDC_ISSUER}/authorize?state=${state}&nonce=${nonce}`,
    );

    vi.mocked(oidc.randomPKCECodeVerifier).mockReturnValue(codeVerifier);
    vi.mocked(oidc.calculatePKCECodeChallenge).mockResolvedValue(codeChallenge);
    vi.mocked(oidc.randomState).mockReturnValue(state);
    vi.mocked(oidc.randomNonce).mockReturnValue(nonce);
    vi.mocked(oidc.buildAuthorizationUrl).mockReturnValue(authorizationUrl);

    const response = await supertest(app).get(OIDC_LOGIN_PATH);

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe(authorizationUrl.href);

    expect(oidc.buildAuthorizationUrl).toHaveBeenCalledWith(
      {},
      {
        redirect_uri: `${config.apiUrl}/api/v1/auth/oidc/callback`,
        scope: "openid profile email",
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        state,
        nonce,
      },
    );

    const transaction = cacheStore.get(`oidc:transaction:${state}`);
    expect(transaction).toBe(JSON.stringify({ codeVerifier, nonce, state }));
  });

  it("should preserve a safe redirect target in the transaction", async () => {
    const state = `state-${uuid()}`;
    const nonce = `nonce-${uuid()}`;
    const codeVerifier = `verifier-${uuid()}`;
    const codeChallenge = `challenge-${uuid()}`;
    const authorizationUrl = new URL(
      `${OIDC_ISSUER}/authorize?state=${state}&nonce=${nonce}`,
    );

    vi.mocked(oidc.randomPKCECodeVerifier).mockReturnValue(codeVerifier);
    vi.mocked(oidc.calculatePKCECodeChallenge).mockResolvedValue(codeChallenge);
    vi.mocked(oidc.randomState).mockReturnValue(state);
    vi.mocked(oidc.randomNonce).mockReturnValue(nonce);
    vi.mocked(oidc.buildAuthorizationUrl).mockReturnValue(authorizationUrl);

    const response = await supertest(app)
      .get(OIDC_LOGIN_PATH)
      .query({ redirect: "/dashboard/boards?tab=active" });

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe(authorizationUrl.href);

    const transaction = cacheStore.get(`oidc:transaction:${state}`);
    expect(transaction).toBe(
      JSON.stringify({
        codeVerifier,
        nonce,
        state,
        redirect: "/dashboard/boards?tab=active",
      }),
    );
  });

  it.each(["https://evil.example/path", "//evil.example/path"])(
    "should ignore an unsafe redirect target: %s",
    async (redirect) => {
      const state = `state-${uuid()}`;
      const nonce = `nonce-${uuid()}`;
      const codeVerifier = `verifier-${uuid()}`;
      const codeChallenge = `challenge-${uuid()}`;
      const authorizationUrl = new URL(
        `${OIDC_ISSUER}/authorize?state=${state}&nonce=${nonce}`,
      );

      vi.mocked(oidc.randomPKCECodeVerifier).mockReturnValue(codeVerifier);
      vi.mocked(oidc.calculatePKCECodeChallenge).mockResolvedValue(
        codeChallenge,
      );
      vi.mocked(oidc.randomState).mockReturnValue(state);
      vi.mocked(oidc.randomNonce).mockReturnValue(nonce);
      vi.mocked(oidc.buildAuthorizationUrl).mockReturnValue(authorizationUrl);

      await supertest(app).get(OIDC_LOGIN_PATH).query({ redirect });

      const transaction = cacheStore.get(`oidc:transaction:${state}`);
      expect(transaction).toBe(JSON.stringify({ codeVerifier, nonce, state }));
    },
  );

  it("should return SERVER_ERROR when creating the authorization URL fails", async () => {
    vi.mocked(oidc.discovery).mockRejectedValueOnce(
      new Error("OIDC discovery failed"),
    );
    const loggerErrorSpy = vi
      .spyOn(logger, "error")
      .mockImplementation(() => logger as never);

    try {
      const response = await supertest(app).get(OIDC_LOGIN_PATH);

      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        message: "Something went wrong!",
        code: "SERVER_ERROR",
      });
      expect(loggerErrorSpy).toHaveBeenCalled();
    } finally {
      loggerErrorSpy.mockRestore();
    }
  });
});

describe("GET /api/v1/auth/oidc/callback", () => {
  const mailWorkerWasRunning = mailWorker.isRunning;

  beforeAll(() => {
    mailWorker.isRunning = true;
    vi.spyOn(mailQueue, "sendAccountVerificationEmail").mockResolvedValue(
      undefined as never,
    );
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    mailWorker.isRunning = mailWorkerWasRunning;
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    cacheStore.clear();
    vi.mocked(oidc.authorizationCodeGrant).mockReset();
  });

  it("should create the user and issue an auth token for a verified email", async () => {
    const email = generateEmail();
    const subject = `subject-${uuid()}`;
    const name = "OIDC Test User";
    const picture = "https://cdn.logchimp.codecarrot.net/test-avatar.png";

    const { response } = await requestOIDCCallback({
      sub: subject,
      email: `  ${email.toUpperCase()}  `,
      email_verified: true,
      name,
      picture,
    });

    expectOIDCRedirect(response);

    const token = extractAuthToken(response.headers["set-cookie"]);
    expect(token).toBeDefined();

    const tokenPayload = verifyToken(token as string) as {
      userId: string;
      email: string;
    };
    expect(tokenPayload.email).toBe(email);

    const user = await database("users")
      .select("userId", "email", "name", "avatar", "password", "isVerified")
      .where({ email })
      .first();

    expect(user).toBeDefined();
    expect(user.userId).toBe(tokenPayload.userId);
    expect(user.email).toBe(email);
    expect(user.name).toBe(name);
    expect(user.avatar).toBe(picture);
    expect(user.password).toBeNull();
    expect(user.isVerified).toBe(true);

    const identity = await database("auth_identities")
      .where({ provider: OIDC_ISSUER, subject })
      .first();

    expect(identity).toMatchObject({
      user_id: user.userId,
      provider: OIDC_ISSUER,
      subject,
      email,
      email_verified: true,
    });
  });

  it("should carry the redirect target through to the oauth callback page", async () => {
    const { response } = await requestOIDCCallback(
      {},
      "/dashboard/boards?tab=active",
    );

    expectOIDCRedirect(response);

    const location = new URL(response.headers.location ?? "");
    expect(location.searchParams.get("redirect")).toBe(
      "/dashboard/boards?tab=active",
    );
    expect(extractAuthToken(response.headers["set-cookie"])).toBeDefined();
  });

  it("should link a verified OIDC identity to an existing account by email", async () => {
    const email = generateEmail();
    const subject = `subject-${uuid()}`;
    const { user } = await createUser({ email });

    const { response } = await requestOIDCCallback({
      sub: subject,
      email: email.toUpperCase(),
      email_verified: true,
    });

    expectOIDCRedirect(response);

    const token = extractAuthToken(response.headers["set-cookie"]);
    expect(token).toBeDefined();

    const tokenPayload = verifyToken(token as string) as {
      userId: string;
      email: string;
    };
    expect(tokenPayload.userId).toBe(user.userId);
    expect(tokenPayload.email).toBe(email);

    const usersWithEmail = await database("users").where({ email });
    expect(usersWithEmail).toHaveLength(1);
    expect(usersWithEmail[0].userId).toBe(user.userId);

    const identity = await database("auth_identities")
      .where({ provider: OIDC_ISSUER, subject })
      .first();

    expect(identity).toMatchObject({
      user_id: user.userId,
      provider: OIDC_ISSUER,
      subject,
      email,
      email_verified: true,
    });
  });

  const unverifiedEmailCases = [
    { description: "missing", value: undefined },
    { description: "false", value: false },
    { description: "a string", value: "true" },
  ];

  it.each(unverifiedEmailCases)(
    "should reject OIDC login when email_verified is $description",
    async ({ value }) => {
      const email = generateEmail();
      const subject = `subject-${uuid()}`;

      const { response } = await requestOIDCCallback({
        sub: subject,
        email,
        email_verified: value,
      });

      expectOIDCRedirect(response, "email_not_verified");
      expect(extractAuthToken(response.headers["set-cookie"])).toBeUndefined();

      const user = await database("users").where({ email }).first();
      expect(user).toBeUndefined();

      const identity = await database("auth_identities")
        .where({ provider: OIDC_ISSUER, subject })
        .first();
      expect(identity).toBeUndefined();
    },
  );

  it("should reject OIDC login with not_allowed when the email claim is missing", async () => {
    const subject = `subject-${uuid()}`;

    const { response } = await requestOIDCCallback({
      sub: subject,
      email: undefined,
    });

    expectOIDCRedirect(response, "not_allowed");
    expect(extractAuthToken(response.headers["set-cookie"])).toBeUndefined();
  });

  it("should reject an already linked identity when email_verified is missing", async () => {
    const email = generateEmail();
    const subject = `subject-${uuid()}`;
    const { user } = await createUser({ email });

    await linkAuthIdentity({
      userId: user.userId,
      subject,
      email: user.email,
    });

    const { response } = await requestOIDCCallback({
      sub: subject,
      email: user.email,
      email_verified: undefined,
    });

    expectOIDCRedirect(response, "email_not_verified");
    expect(extractAuthToken(response.headers["set-cookie"])).toBeUndefined();
  });

  it("should reject an unverified identity before linking it to an existing account", async () => {
    const email = generateEmail();
    const subject = `subject-${uuid()}`;
    const { user } = await createUser({ email });

    const verifyCallbackSpy = vi
      .spyOn(OIDCService.prototype, "VerifyCallback")
      .mockResolvedValue({
        issuer: OIDC_ISSUER,
        subject,
        email,
        emailVerified: false,
      });

    try {
      const response = await supertest(app)
        .get(OIDC_CALLBACK_PATH)
        .query({ state: "test-state" });

      expectOIDCRedirect(response, "email_not_verified");
      expect(extractAuthToken(response.headers["set-cookie"])).toBeUndefined();

      const identity = await database("auth_identities")
        .where({ provider: OIDC_ISSUER, subject })
        .first();
      expect(identity).toBeUndefined();

      const userRow = await database("users")
        .where({ userId: user.userId })
        .first();
      expect(userRow).toBeDefined();
    } finally {
      verifyCallbackSpy.mockRestore();
    }
  });

  it("should reject a linked identity when VerifyCallback reports an unverified email", async () => {
    const email = generateEmail();
    const subject = `subject-${uuid()}`;
    const { user } = await createUser({ email });

    await linkAuthIdentity({
      userId: user.userId,
      subject,
      email: user.email,
    });

    const verifyCallbackSpy = vi
      .spyOn(OIDCService.prototype, "VerifyCallback")
      .mockResolvedValue({
        issuer: OIDC_ISSUER,
        subject,
        email: user.email,
        emailVerified: false,
      });

    try {
      const response = await supertest(app)
        .get(OIDC_CALLBACK_PATH)
        .query({ state: "test-state" });

      expectOIDCRedirect(response, "email_not_verified");
      expect(extractAuthToken(response.headers["set-cookie"])).toBeUndefined();

      const identity = await database("auth_identities")
        .where({ provider: OIDC_ISSUER, subject })
        .first();
      expect(identity).toMatchObject({
        user_id: user.userId,
        email_verified: true,
      });
    } finally {
      verifyCallbackSpy.mockRestore();
    }
  });

  it("should reject a blocked user before issuing an auth token", async () => {
    const userId = uuid();
    const email = generateEmail();
    const subject = `subject-${uuid()}`;

    await createUser({
      id: userId,
      email,
      isBlocked: true,
    });
    await linkAuthIdentity({ userId, subject, email });

    const { response } = await requestOIDCCallback({
      sub: subject,
      email,
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("USER_BLOCK");
    expect(response.body.message).toBe("User is Blocked");
    expect(extractAuthToken(response.headers["set-cookie"])).toBeUndefined();
  });

  it("should reject a user without permissions before issuing an auth token", async () => {
    const email = generateEmail();
    const subject = `subject-${uuid()}`;
    const { user } = await createUser({ email });

    await removeRoleFromUserId(user.userId, {
      name: "@everyone",
      isSystem: true,
    });
    await linkAuthIdentity({
      userId: user.userId,
      subject,
      email: user.email,
    });

    const { response } = await requestOIDCCallback({
      sub: subject,
      email: user.email,
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("ACCESS_DENIED");
    expect(response.body.message).toBe("Access denied");
    expect(extractAuthToken(response.headers["set-cookie"])).toBeUndefined();
  });
});
