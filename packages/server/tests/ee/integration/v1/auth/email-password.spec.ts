import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import supertest from "supertest";
import { v4 as uuid } from "uuid";

import app from "../../../utils/app";
import { licenseService } from "../../../../../src/ee/do-not-remove/services/LicenseService";
import { ENTERPRISE_LICENSE } from "../../../utils";
import { domainBlacklistManager } from "../../../../../src/ee/services/auth/auth.service";
import database from "../../../../../src/database";
import { createToken } from "../../../../../src/services/token.service";
import { createUser } from "../../../../utils/seed/user";

const BLACKLISTED_DOMAINS = "example.com, test.com, spam.com, badsite.org";

function blacklistedEmail() {
  return `user${uuid().replaceAll("-", "")}@spam.com`;
}

function allowedEmail() {
  return `user${uuid().replaceAll("-", "")}@allowed.com`;
}

describe("POST /api/v1/auth/signup", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(() => {
    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterEach(() => {
    delete process.env.LOGCHIMP_BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw EMAIL_DOMAIN_BLACKLISTED", async () => {
    const response = await supertest(app).post("/api/v1/auth/signup").send({
      email: "test@test.com",
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");
  });

  it("should not throw EMAIL_DOMAIN_BLACKLISTED for allowed email", async () => {
    const email = allowedEmail();
    const response = await supertest(app).post("/api/v1/auth/signup").send({
      email,
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe(email);
  });

  it("should throw EMAIL_DOMAIN_BLACKLISTED", async () => {
    const response = await supertest(app).post("/api/v1/auth/login").send({
      email: "test@spam.com",
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");
  });

  it("should not throw EMAIL_DOMAIN_BLACKLISTED for allowed email", async () => {
    const email = allowedEmail();
    await createUser({ email });

    const response = await supertest(app).post("/api/v1/auth/login").send({
      email,
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(email);
  });
});

describe("POST /api/v1/auth/login", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw EMAIL_DOMAIN_BLACKLISTED", async () => {
    process.env.LOGCHIMP_BLACKLISTED_DOMAINS =
      "example.com, test.com, spam.com, badsite.org";
    domainBlacklistManager.reset();

    const response = await supertest(app).post("/api/v1/auth/login").send({
      email: "test@spam.com",
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");

    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = undefined;
    domainBlacklistManager.reset();
  });

  it("should not throw EMAIL_DOMAIN_BLACKLISTED for allowed email", async () => {
    const email = allowedEmail();
    await createUser({ email });

    const response = await supertest(app).post("/api/v1/auth/login").send({
      email,
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(email);
  });
});

describe("POST /api/v1/auth/email/verify", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(() => {
    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterEach(() => {
    delete process.env.LOGCHIMP_BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw EMAIL_DOMAIN_BLACKLISTED for authenticated user with blacklisted domain", async () => {
    const { user } = await createUser({ email: blacklistedEmail() });

    const response = await supertest(app)
      .post("/api/v1/auth/email/verify")
      .set("Authorization", `Bearer ${user.authToken}`)
      // body email is allowed: route must check the authenticated user
      .send({ email: allowedEmail() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");

    // handler did not run: no verification token was created
    const verificationToken = await database
      .select()
      .from("emailVerification")
      .where({ email: user.email })
      .first();
    expect(verificationToken).toBeUndefined();
  });

  it("should not throw EMAIL_DOMAIN_BLACKLISTED when authenticated user domain is allowed", async () => {
    const { user } = await createUser({ email: allowedEmail() });

    const response = await supertest(app)
      .post("/api/v1/auth/email/verify")
      .set("Authorization", `Bearer ${user.authToken}`)
      // body email is blacklisted: route must ignore it and check the authenticated user
      .send({ email: blacklistedEmail() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.verify.success).toBe(true);
  });
});

describe("POST /api/v1/auth/email/validate", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(() => {
    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterEach(() => {
    delete process.env.LOGCHIMP_BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  async function seedEmailVerificationToken(email: string) {
    const { user } = await createUser({ email });

    const tokenPayload = {
      userId: user.userId,
      email: user.email,
      type: "emailVerification",
    };

    const token = createToken(tokenPayload, {
      expiresIn: "2h",
    });

    await database
      .insert({
        email: tokenPayload.email,
        token,
      })
      .into("emailVerification");

    return { user, token };
  }

  it("should throw EMAIL_DOMAIN_BLACKLISTED for token with blacklisted domain", async () => {
    const { user, token } = await seedEmailVerificationToken(
      blacklistedEmail(),
    );

    const response = await supertest(app)
      .post("/api/v1/auth/email/validate")
      // body email is allowed: route must check the token email
      .send({ token, email: allowedEmail() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");

    // handler did not run: token was not consumed
    const verificationToken = await database
      .select()
      .from("emailVerification")
      .where({ email: user.email })
      .first();
    expect(verificationToken).toBeDefined();
  });

  it("should not throw EMAIL_DOMAIN_BLACKLISTED when token domain is allowed", async () => {
    const { user, token } = await seedEmailVerificationToken(allowedEmail());

    const response = await supertest(app)
      .post("/api/v1/auth/email/validate")
      // body email is blacklisted: route must ignore it and check the token email
      .send({ token, email: blacklistedEmail() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.verify.success).toBeTruthy();

    // handler ran: token was consumed
    const verificationToken = await database
      .select()
      .from("emailVerification")
      .where({ email: user.email })
      .first();
    expect(verificationToken).toBeUndefined();
  });
});

async function seedResetPasswordToken(email: string) {
  const { user } = await createUser({ email });

  const tokenPayload = { email: user.email, type: "resetPassword" };
  const token = createToken(tokenPayload, {
    expiresIn: "2h",
  });

  await database("resetPassword").insert({
    email: user.email,
    token,
    createdAt: new Date(),
  });

  return { user, token };
}

describe("POST /api/v1/auth/password/reset", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(() => {
    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterEach(() => {
    delete process.env.LOGCHIMP_BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw EMAIL_DOMAIN_BLACKLISTED for blacklisted body email", async () => {
    const response = await supertest(app)
      .post("/api/v1/auth/password/reset")
      .send({ email: blacklistedEmail() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");
  });

  it("should not throw EMAIL_DOMAIN_BLACKLISTED for allowed body email", async () => {
    const { user } = await createUser({ email: allowedEmail() });

    const response = await supertest(app)
      .post("/api/v1/auth/password/reset")
      .send({ email: user.email });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.reset.success).toBe(true);
  });
});

describe("POST /api/v1/auth/password/validateToken", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(() => {
    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterEach(() => {
    delete process.env.LOGCHIMP_BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  // Unlike password/set, this route has no domainBlacklist middleware in
  // ee/routes/v1/auth.ts; the blacklist is only enforced when setting the password.
  it("should not throw EMAIL_DOMAIN_BLACKLISTED for token with blacklisted domain", async () => {
    const { user, token } = await seedResetPasswordToken(blacklistedEmail());

    const response = await supertest(app)
      .post("/api/v1/auth/password/validateToken")
      .send({ token });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.reset.valid).toBe(true);
    expect(response.body.reset.email).toBe(user.email);
  });
});

describe("POST /api/v1/auth/password/set", () => {
  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(() => {
    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterEach(() => {
    delete process.env.LOGCHIMP_BLACKLISTED_DOMAINS;
    domainBlacklistManager.reset();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("should throw EMAIL_DOMAIN_BLACKLISTED for token with blacklisted domain", async () => {
    const { user, token } = await seedResetPasswordToken(blacklistedEmail());

    const response = await supertest(app)
      .post("/api/v1/auth/password/set")
      // body email is allowed: route must check the token email
      .send({ token, password: "newPassword", email: allowedEmail() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");

    // handler did not run: token was not consumed
    const resetToken = await database
      .select()
      .from("resetPassword")
      .where({ email: user.email })
      .first();
    expect(resetToken).toBeDefined();
  });

  it("should not throw EMAIL_DOMAIN_BLACKLISTED when token domain is allowed", async () => {
    const { user, token } = await seedResetPasswordToken(allowedEmail());

    const response = await supertest(app)
      .post("/api/v1/auth/password/set")
      // body email is blacklisted: route must ignore it and check the token email
      .send({ token, password: "newPassword", email: blacklistedEmail() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      reset: { success: true },
    });

    // handler ran: token was consumed
    const resetToken = await database
      .select()
      .from("resetPassword")
      .where({ email: user.email })
      .first();
    expect(resetToken).toBeUndefined();
  });
});
