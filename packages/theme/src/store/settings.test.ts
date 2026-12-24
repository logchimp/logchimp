import axios from "axios";
import { createPinia, setActivePinia } from "pinia";
import type { components } from "@logchimp/api-ts-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSettingStore } from "./settings";

vi.mock("axios", () => ({
  default: vi.fn(),
}));

const mockedAxios = vi.mocked(axios);

type SiteSettings = components["schemas"]["SiteSettings"];

function makeSettings(overrides: Partial<SiteSettings> = {}): SiteSettings {
  return {
    title: "Fetched Title",
    description: "Fetched description",
    logo: "https://example.com/logo.png",
    icon: "https://example.com/icon.png",
    accentColor: "#ff0000",
    googleAnalyticsId: "G-123",
    isPoweredBy: false,
    allowSignup: false,
    developer_mode: true,
    hasValidLicense: true,
    labs: {
      voteOnBehalf: true,
    },
    ...overrides,
  };
}

describe("useSettingStore", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    setActivePinia(createPinia());
    mockedAxios.mockReset();
    consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
    vi.clearAllMocks();
  });

  describe("getSiteSettings", () => {
    it("assigns response.data.settings into state on success", async () => {
      const payload = makeSettings();
      mockedAxios.mockResolvedValue({ data: { settings: payload } });

      const store = useSettingStore();
      await expect(store.getSiteSettings()).resolves.toBeUndefined();

      expect(mockedAxios).toHaveBeenCalledTimes(1);
      expect(mockedAxios).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "get",
          url: expect.stringContaining("/api/v1/settings/site"),
        }),
      );
      expect(store.settings).toEqual(payload);
      expect(store.get).toEqual(payload);
      expect(store.labs).toEqual(payload.labs);
    });

    it("leaves state unchanged and does not throw on failure", async () => {
      const store = useSettingStore();
      const initialLogo = "https://example.com/initial-logo.png";
      store.updateLogo({ logo: initialLogo });
      const before = {
        ...store.settings,
        labs: { ...store.settings.labs },
      };

      mockedAxios.mockRejectedValue(new Error("Network error"));

      await expect(store.getSiteSettings()).resolves.toBeUndefined();

      expect(store.settings).toEqual(before);
      expect(store.settings.logo).toBe(initialLogo);
      expect(consoleError).toHaveBeenCalledWith(expect.any(Error));
    });
  });

  describe("updateSettings", () => {
    it("merges the payload into existing state", () => {
      const store = useSettingStore();
      store.updateSettings(makeSettings());

      store.updateSettings({
        title: "Updated Title",
        description: "Updated description",
      } as unknown as SiteSettings);

      expect(store.settings.title).toBe("Updated Title");
      expect(store.settings.description).toBe("Updated description");
      // Fields absent from the payload are preserved.
      expect(store.settings.logo).toBe("https://example.com/logo.png");
      expect(store.settings.icon).toBe("https://example.com/icon.png");
      expect(store.settings.accentColor).toBe("#ff0000");
      expect(store.settings.isPoweredBy).toBe(false);
      expect(store.settings.labs).toEqual({ voteOnBehalf: true });
    });
  });

  describe("updateLabs", () => {
    it("merges into settings.labs without touching other settings", () => {
      const store = useSettingStore();
      store.updateSettings(
        makeSettings({
          title: "Kept Title",
          labs: { voteOnBehalf: true },
        }),
      );

      store.updateLabs({ voteOnBehalf: false });

      expect(store.settings.labs).toEqual({ voteOnBehalf: false });
      expect(store.labs).toEqual({ voteOnBehalf: false });
      expect(store.settings.title).toBe("Kept Title");
      expect(store.settings.logo).toBe("https://example.com/logo.png");
    });
  });

  describe("updateLogo", () => {
    it("sets only the logo", () => {
      const store = useSettingStore();
      store.updateSettings(
        makeSettings({
          title: "Kept Title",
          logo: "https://example.com/old-logo.png",
          labs: { voteOnBehalf: true },
        }),
      );

      store.updateLogo({ logo: "https://example.com/new-logo.png" });

      expect(store.settings.logo).toBe("https://example.com/new-logo.png");
      expect(store.settings.title).toBe("Kept Title");
      expect(store.settings.description).toBe("Fetched description");
      expect(store.settings.labs).toEqual({ voteOnBehalf: true });
    });
  });
});
