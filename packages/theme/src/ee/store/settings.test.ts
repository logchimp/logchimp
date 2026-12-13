import { createPinia, setActivePinia } from "pinia";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("../../store/user", () => ({
  useUserStore: () => ({ authToken: "" }),
}));

import { SettingsEE } from "../modules/settings";
import { useSettingsEEStore } from "./settings";

describe("EE settings store license validation", () => {
  const checkLicense = vi.spyOn(SettingsEE.prototype, "checkLicense");

  beforeEach(() => {
    setActivePinia(createPinia());
    checkLicense.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("grants access only for a well-formed active license", async () => {
    checkLicense.mockResolvedValue({ status: "active", hierarchy: 2 });

    const store = useSettingsEEStore();
    await store.getLicenseInfo();

    expect(store.hasValidLicense).toBe(true);
    expect(store.license).toEqual({ status: "active", hierarchy: 2 });
    expect(store.licenseCheckUnavailable).toBe(false);
  });

  it("clears a previously active license when a refresh fails", async () => {
    vi.useFakeTimers();
    checkLicense
      .mockResolvedValueOnce({ status: "active", hierarchy: 2 })
      .mockRejectedValueOnce(new Error("Network error"));

    const store = useSettingsEEStore();
    await store.getLicenseInfo();
    expect(store.hasValidLicense).toBe(true);

    await vi.advanceTimersByTimeAsync(5001);
    await store.getLicenseInfo();

    expect(store.hasValidLicense).toBe(false);
    expect(store.license).toEqual({ status: "", hierarchy: 0 });
    expect(store.licenseCheckUnavailable).toBe(true);
  });

  it("keeps invalid licenses distinct from unavailable checks", async () => {
    checkLicense.mockRejectedValue({
      response: { data: { code: "LICENSE_VALIDATION_FAILED" } },
    });

    const store = useSettingsEEStore();
    await store.getLicenseInfo();

    expect(store.hasValidLicense).toBe(false);
    expect(store.licenseCheckUnavailable).toBe(false);
  });

  it("marks API errors as unavailable", async () => {
    checkLicense.mockRejectedValue({
      response: { data: { code: "SERVER_ERROR" } },
    });

    const store = useSettingsEEStore();
    await store.getLicenseInfo();

    expect(store.hasValidLicense).toBe(false);
    expect(store.licenseCheckUnavailable).toBe(true);
  });

  it("denies access and marks malformed responses unavailable", async () => {
    checkLicense.mockResolvedValue({
      status: "active",
      hierarchy: "2",
    } as never);

    const store = useSettingsEEStore();
    await store.getLicenseInfo();

    expect(store.hasValidLicense).toBe(false);
    expect(store.license).toEqual({ status: "", hierarchy: 0 });
    expect(store.licenseCheckUnavailable).toBe(true);
  });

  it("denies inactive licenses without marking the check unavailable", async () => {
    checkLicense.mockResolvedValue({
      status: "inactive",
      hierarchy: 0,
    } as never);

    const store = useSettingsEEStore();
    await store.getLicenseInfo();

    expect(store.hasValidLicense).toBe(false);
    expect(store.license.status).toBe("inactive");
    expect(store.licenseCheckUnavailable).toBe(false);
  });
});
