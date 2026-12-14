import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import request from "supertest";
import { domainBlacklist } from "./domainBlacklist";
import { domainBlacklistManager } from "../services/auth/auth.service";

function sendSuccess(_req: Request, res: Response) {
  res.status(200).json({ success: true });
}

function createApp() {
  const app = express();
  app.use(express.json());

  // Simulates `validateEmailToken`, which stores the token's email on `req`.
  const fakeValidateEmailToken = (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    (req as Request & { email?: unknown }).email = req.headers["x-token-email"];
    next();
  };

  // Simulates `authRequired`, which stores the authenticated user on `req`.
  const fakeAuthRequired = (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    (req as Request & { user?: { email?: unknown } }).user = {
      email: req.headers["x-user-email"],
    };
    next();
  };

  app.post("/test/body", domainBlacklist("body"), sendSuccess);
  app.post(
    "/test/token",
    fakeValidateEmailToken,
    domainBlacklist("emailToken"),
    sendSuccess,
  );
  app.post(
    "/test/user",
    fakeAuthRequired,
    domainBlacklist("authUser"),
    sendSuccess,
  );

  return app;
}

describe("domainBlacklist middleware", () => {
  // biome-ignore lint/suspicious/noImplicitAnyLet: express type
  let app;

  beforeEach(() => {
    app = createApp();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    domainBlacklistManager.reset();
  });

  it("should block blacklisted domains", async () => {
    vi.stubEnv(
      "LOGCHIMP_BLACKLISTED_DOMAINS",
      "example.com, test.com, spam.com, badsite.org",
    );
    domainBlacklistManager.reset();

    const res = await request(app)
      .post("/test/body")
      .send({ email: "user@example.com" });

    expect(res.status).toBe(403);
  });

  it("should allow non-blacklisted domains", async () => {
    vi.stubEnv(
      "LOGCHIMP_BLACKLISTED_DOMAINS",
      "example.com, test.com, spam.com, badsite.org",
    );
    domainBlacklistManager.reset();

    const res = await request(app)
      .post("/test/body")
      .send({ email: "hello@good.com" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it("should reject invalid email formats", async () => {
    vi.stubEnv("LOGCHIMP_BLACKLISTED_DOMAINS", "example.com, test.com");
    domainBlacklistManager.reset();

    const res = await request(app)
      .post("/test/body")
      .send({ email: "not-an-email" });

    expect(res.status).toBe(400);
  });

  it("should allow subdomains unless explicitly blacklisted", async () => {
    vi.stubEnv("LOGCHIMP_BLACKLISTED_DOMAINS", "example.com");
    domainBlacklistManager.reset();

    const res = await request(app)
      .post("/test/body")
      .send({ email: "user@sub.example.com" });

    expect(res.status).toBe(200);
  });

  it("should allow if blacklist is empty", async () => {
    vi.stubEnv("LOGCHIMP_BLACKLISTED_DOMAINS", "");
    domainBlacklistManager.reset();

    const res = await request(app)
      .post("/test/body")
      .send({ email: "user@example.com" });

    expect(res.status).toBe(200);
  });

  it("should reject invalid email domains", async () => {
    vi.stubEnv("LOGCHIMP_BLACKLISTED_DOMAINS", "");
    domainBlacklistManager.reset();

    const res = await request(app)
      .post("/test/body")
      .send({ email: "user@invalid" });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("EMAIL_INVALID");
  });

  it("should block multiple blacklisted domains", async () => {
    vi.stubEnv(
      "LOGCHIMP_BLACKLISTED_DOMAINS",
      "example.com, test.com, spam.com",
    );
    domainBlacklistManager.reset();

    let res = await request(app)
      .post("/test/body")
      .send({ email: "user@test.com" });
    expect(res.status).toBe(403);

    res = await request(app)
      .post("/test/body")
      .send({ email: "user@spam.com" });
    expect(res.status).toBe(403);
  });

  it("should handle case insensitivity for blacklisted domains", async () => {
    vi.stubEnv("LOGCHIMP_BLACKLISTED_DOMAINS", "EXAMPLE.COM");
    domainBlacklistManager.reset();

    const res = await request(app)
      .post("/test/body")
      .send({ email: "User@Example.Com" });

    // Domain is normalized to lowercase before checking blacklist
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");
  });

  describe("email source isolation", () => {
    beforeEach(() => {
      vi.stubEnv("LOGCHIMP_BLACKLISTED_DOMAINS", "example.com");
      domainBlacklistManager.reset();
    });

    it("should block a blacklisted token email even when body email is allowed", async () => {
      const res = await request(app)
        .post("/test/token")
        .set("x-token-email", "user@example.com")
        .send({ email: "user@good.com" });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");
    });

    it("should ignore a blacklisted body email when the token email is allowed", async () => {
      const res = await request(app)
        .post("/test/token")
        .set("x-token-email", "user@good.com")
        .send({ email: "user@example.com" });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("should reject token requests without a token email instead of falling back to body email", async () => {
      const res = await request(app)
        .post("/test/token")
        .send({ email: "user@good.com" });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("EMAIL_INVALID");
    });

    it("should block a blacklisted authenticated user email even when body email is allowed", async () => {
      const res = await request(app)
        .post("/test/user")
        .set("x-user-email", "user@example.com")
        .send({ email: "user@good.com" });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");
    });

    it("should ignore a blacklisted body email when the authenticated user email is allowed", async () => {
      const res = await request(app)
        .post("/test/user")
        .set("x-user-email", "user@good.com")
        .send({ email: "user@example.com" });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
