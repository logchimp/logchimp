import { beforeEach, describe, expect, it, vi } from "vitest";
import type { components } from "@logchimp/api-ts-types";

import type { IAuthenticationMiddlewareUser } from "../../types";
import type { ILicenseGuardMiddleware } from "../types";

const { getSettings } = vi.hoisted(() => ({
  getSettings: vi.fn(),
}));

vi.mock("../repository/workspace", () => ({
  workspaceRepository: class {
    GetSettings = getSettings;
  },
}));

import { WorkspaceService } from "./workspace";

const SETTINGS: components["schemas"]["SiteSettings"] = {
  title: "LogChimp",
  description: null,
  logo: null,
  icon: null,
  accentColor: null,
  isPoweredBy: true,
  allowSignup: true,
  developer_mode: false,
  hasValidLicense: true,
  labs: {
    voteOnBehalf: false,
    commentSpamModeration: false,
  },
  blockedDomains: ["example.com"],
  oidcLogin: true,
};

const PRO_SUBSCRIPTION: ILicenseGuardMiddleware = {
  subscription_type: "pro",
  hierarchy: 1,
};

const BUSINESS_SUBSCRIPTION: ILicenseGuardMiddleware = {
  subscription_type: "business",
  hierarchy: 2,
};

function createUser(
  overrides: Partial<IAuthenticationMiddlewareUser> = {},
): IAuthenticationMiddlewareUser {
  return {
    userId: "user-1",
    name: "Test User",
    username: "testuser",
    email: "test@example.com",
    isOwner: false,
    isBlocked: false,
    permissions: ["settings:read"],
    ...overrides,
  };
}

describe("WorkspaceService.GetSettings", () => {
  const workspace = new WorkspaceService();

  beforeEach(() => {
    getSettings.mockReset();
    getSettings.mockResolvedValue(SETTINGS);
  });

  it("hides all internal settings without a subscription", async () => {
    const settings = await workspace.GetSettings(createUser(), undefined);

    expect(settings).not.toHaveProperty("blockedDomains");
    expect(settings).not.toHaveProperty("oidcLogin");
  });

  it("hides all internal settings on a free plan", async () => {
    const settings = await workspace.GetSettings(createUser(), {
      subscription_type: "free",
      hierarchy: 0,
    });

    expect(settings).not.toHaveProperty("blockedDomains");
    expect(settings).not.toHaveProperty("oidcLogin");
  });

  it("shows blockedDomains but not oidcLogin on a pro plan", async () => {
    const settings = await workspace.GetSettings(
      createUser(),
      PRO_SUBSCRIPTION,
    );

    expect(settings).toHaveProperty("blockedDomains", ["example.com"]);
    expect(settings).not.toHaveProperty("oidcLogin");
  });

  it("shows both internal settings on a business plan", async () => {
    const settings = await workspace.GetSettings(
      createUser(),
      BUSINESS_SUBSCRIPTION,
    );

    expect(settings).toHaveProperty("blockedDomains", ["example.com"]);
    expect(settings).toHaveProperty("oidcLogin", true);
  });

  it("shows public tier-gated settings to unauthenticated callers", async () => {
    const settings = await workspace.GetSettings(
      undefined,
      BUSINESS_SUBSCRIPTION,
    );

    expect(settings).not.toHaveProperty("blockedDomains");
    expect(settings).toHaveProperty("oidcLogin", true);
  });

  it("shows blockedDomains to owners", async () => {
    const settings = await workspace.GetSettings(
      createUser({ isOwner: true, permissions: [] }),
      PRO_SUBSCRIPTION,
    );

    expect(settings).toHaveProperty("blockedDomains", ["example.com"]);
  });

  it("hides permission-gated settings from users without the permission", async () => {
    const settings = await workspace.GetSettings(
      createUser({ permissions: [] }),
      BUSINESS_SUBSCRIPTION,
    );

    expect(settings).not.toHaveProperty("blockedDomains");
    expect(settings).toHaveProperty("oidcLogin", true);
  });

  it("hides permission-gated settings from blocked users", async () => {
    const settings = await workspace.GetSettings(
      createUser({ isBlocked: true }),
      BUSINESS_SUBSCRIPTION,
    );

    expect(settings).not.toHaveProperty("blockedDomains");
    expect(settings).toHaveProperty("oidcLogin", true);
  });
});
