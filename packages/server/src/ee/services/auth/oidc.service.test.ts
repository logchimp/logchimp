import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../cache", () => ({
  default: {
    getdel: vi.fn(),
    set: vi.fn(),
  },
  isActive: false,
  valkey: null,
}));

async function loadOIDCService(env: {
  issuer?: string;
  clientId?: string;
  clientSecret?: string;
}) {
  vi.stubEnv("LOGCHIMP_OIDC_ISSUER", env.issuer ?? "");
  vi.stubEnv("LOGCHIMP_OIDC_CLIENT_ID", env.clientId ?? "");
  vi.stubEnv("LOGCHIMP_OIDC_CLIENT_SECRET", env.clientSecret ?? "");

  const { OIDCService } = await import("./oidc.service");
  return OIDCService;
}

describe("OIDCService.isEnabled", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("should be true when issuer, client ID, and client secret are configured", async () => {
    const OIDCService = await loadOIDCService({
      issuer: "https://oidc.example.com",
      clientId: "client-id",
      clientSecret: "client-secret",
    });

    expect(OIDCService.isEnabled).toBe(true);
  });

  it("should be false when issuer is missing", async () => {
    const OIDCService = await loadOIDCService({
      clientId: "client-id",
      clientSecret: "client-secret",
    });

    expect(OIDCService.isEnabled).toBe(false);
  });

  it("should be false when client ID is missing", async () => {
    const OIDCService = await loadOIDCService({
      issuer: "https://oidc.example.com",
      clientSecret: "client-secret",
    });

    expect(OIDCService.isEnabled).toBe(false);
  });

  it("should be false when client secret is missing", async () => {
    const OIDCService = await loadOIDCService({
      issuer: "https://oidc.example.com",
      clientId: "client-id",
    });

    expect(OIDCService.isEnabled).toBe(false);
  });

  it("should be false when no OIDC settings are configured", async () => {
    const OIDCService = await loadOIDCService({});

    expect(OIDCService.isEnabled).toBe(false);
  });
});
