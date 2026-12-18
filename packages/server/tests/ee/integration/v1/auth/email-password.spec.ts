import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import supertest from "supertest";

import app from "../../../utils/app";
import { licenseService } from "../../../../../src/ee/do-not-remove/services/LicenseService";
import { ENTERPRISE_LICENSE } from "../../../utils";
import { domainBlacklistManager } from "../../../../../src/ee/services/auth/auth.service";

describe("POST /api/v1/auth/signup", () => {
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

    const response = await supertest(app).post("/api/v1/auth/signup").send({
      email: "test@test.com",
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("EMAIL_DOMAIN_BLACKLISTED");

    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = undefined;
    domainBlacklistManager.reset();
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
});
