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

import app from "../../utils/app";
import * as cache from "../../../../src/cache";
import { CACHE_KEYS } from "../../../../src/cache/keys";
import { createUser } from "../../../utils/seed/user";
import { createRoleWithPermissions } from "../../../utils/createRoleWithPermissions";
import { OIDCService } from "../../../../src/ee/services/auth/oidc.service";
import { domainBlacklistManager } from "../../../../src/ee/services/auth/auth.service";
import { licenseService } from "../../../../src/ee/do-not-remove/services/LicenseService";
import { ENTERPRISE_LICENSE } from "../../utils";

const BLOCKED_DOMAINS = ["example.com", "test.com", "spam.com"];

describe("GET /api/v1/settings/site", () => {
  const originalBlacklistedDomains = process.env.LOGCHIMP_BLACKLISTED_DOMAINS;

  beforeAll(() => {
    vi.spyOn(licenseService, "checkLicense").mockResolvedValue(
      ENTERPRISE_LICENSE,
    );
  });

  beforeEach(async () => {
    vi.mocked(licenseService.checkLicense).mockResolvedValue(
      ENTERPRISE_LICENSE,
    );

    process.env.LOGCHIMP_BLACKLISTED_DOMAINS = BLOCKED_DOMAINS.join(",");
    domainBlacklistManager.reset();

    if (cache.isActive) {
      await cache.valkey.del(CACHE_KEYS.SITE_SETTINGS);
    }
  });

  afterAll(() => {
    vi.restoreAllMocks();

    if (originalBlacklistedDomains === undefined) {
      delete process.env.LOGCHIMP_BLACKLISTED_DOMAINS;
    } else {
      process.env.LOGCHIMP_BLACKLISTED_DOMAINS = originalBlacklistedDomains;
    }
    domainBlacklistManager.reset();
  });

  async function createSettingsReader() {
    const { user } = await createUser();
    await createRoleWithPermissions(user.userId, ["settings:read"], {
      roleName: "Settings reader",
    });

    return user;
  }

  it("should omit EE settings for unauthenticated requests", async () => {
    const response = await supertest(app).get("/api/v1/settings/site");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const settings = response.body.settings;
    expect(settings.blockedDomains).toBeUndefined();
    // expect(settings.oidcLogin).toBeDefined();
  });

  it("should omit EE settings for users without 'settings:read' permission", async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .get("/api/v1/settings/site")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const settings = response.body.settings;
    expect(settings.blockedDomains).toBeUndefined();
    // expect(settings.oidcLogin).toBeUndefined();
  });

  it("should report blocked domains for users with 'settings:read' permission", async () => {
    const user = await createSettingsReader();

    const response = await supertest(app)
      .get("/api/v1/settings/site")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.settings.blockedDomains).toEqual(BLOCKED_DOMAINS);
  });

  it("should report whether OIDC login is enabled", async () => {
    const user = await createSettingsReader();

    const response = await supertest(app)
      .get("/api/v1/settings/site")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.settings.oidcLogin).toBe(OIDCService.isEnabled);
  });

  it("should report EE settings to owners", async () => {
    const { user } = await createUser({ isOwner: true });

    const response = await supertest(app)
      .get("/api/v1/settings/site")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.settings.blockedDomains).toEqual(BLOCKED_DOMAINS);
    expect(response.body.settings.oidcLogin).toBe(OIDCService.isEnabled);
  });

  it("should report EE settings without authentication", async () => {
    const response = await supertest(app).get("/api/v1/settings/site");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.settings.blockedDomains).toBeUndefined();
    expect(response.body.settings.oidcLogin).toBe(OIDCService.isEnabled);
  });

  it.skip("should omit EE settings without a paid license", async () => {
    const user = await createSettingsReader();
    vi.mocked(licenseService.checkLicense).mockResolvedValueOnce({
      ...ENTERPRISE_LICENSE,
      subscription_type: "free",
      hierarchy: 0,
    });

    const response = await supertest(app)
      .get("/api/v1/settings/site")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const settings = response.body.settings;
    expect(settings.blockedDomains).toBeUndefined();
    expect(settings.oidcLogin).toBeUndefined();
  });
});
