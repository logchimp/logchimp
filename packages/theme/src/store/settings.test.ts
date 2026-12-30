import axios from "axios";
import { createPinia, setActivePinia } from "pinia";
import type { components } from "@logchimp/api-ts-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VITE_API_URL } from "../constants";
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
    oidcLogin: true,
    labs: {
      voteOnBehalf: true,
      commentSpamModeration: true,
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

  describe("initial state", () => {
    it("starts with the documented defaults", () => {
      const store = useSettingStore();

      const defaults: SiteSettings = {
        title: "",
        description: "",
        logo: "",
        icon: "",
        accentColor: "",
        googleAnalyticsId: "",
        isPoweredBy: true,
        allowSignup: true,
        developer_mode: false,
        hasValidLicense: false,
        oidcLogin: false,
        labs: {
          voteOnBehalf: false,
          commentSpamModeration: false,
        },
      };

      expect(store.settings).toEqual(defaults);
      expect(store.get).toEqual(defaults);
      expect(store.labs).toEqual(defaults.labs);
    });

    it("shares state between useSettingStore() calls for the same Pinia instance", () => {
      const first = useSettingStore();
      first.updateLogo({ logo: "https://example.com/shared-logo.png" });

      const second = useSettingStore();

      expect(second.settings.logo).toBe("https://example.com/shared-logo.png");
      expect(second.get.logo).toBe("https://example.com/shared-logo.png");
    });
  });

  describe("getSiteSettings", () => {
    it("assigns response.data.settings into state on success", async () => {
      const payload = makeSettings();
      mockedAxios.mockResolvedValue({ data: { settings: payload } });

      const store = useSettingStore();
      await expect(store.getSiteSettings()).resolves.toBeUndefined();

      expect(mockedAxios).toHaveBeenCalledTimes(1);
      expect(mockedAxios).toHaveBeenCalledWith({
        method: "get",
        url: `${VITE_API_URL}/api/v1/settings/site`,
      });
      expect(store.settings).toEqual(payload);
      expect(store.get).toEqual(payload);
      expect(store.labs).toEqual(payload.labs);
      expect(consoleError).not.toHaveBeenCalled();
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

    it("merges fetched settings into pre-existing state instead of replacing it", async () => {
      const store = useSettingStore();
      store.updateSettings(
        makeSettings({
          title: "Stale Title",
          logo: "https://example.com/stale-logo.png",
          blockedDomains: ["blocked.example"],
        }),
      );

      const payload = makeSettings({ title: "Fetched Title" });
      mockedAxios.mockResolvedValue({ data: { settings: payload } });

      await expect(store.getSiteSettings()).resolves.toBeUndefined();

      // Fields present in the response are overwritten...
      expect(store.settings.title).toBe("Fetched Title");
      expect(store.settings.logo).toBe("https://example.com/logo.png");
      // ...while fields absent from the response are preserved (merge, not replace).
      expect(store.settings.blockedDomains).toEqual(["blocked.example"]);
    });

    it("leaves state unchanged and does not log when response settings is missing", async () => {
      const store = useSettingStore();
      store.updateLogo({ logo: "https://example.com/initial-logo.png" });
      const before = {
        ...store.settings,
        labs: { ...store.settings.labs },
      };

      mockedAxios.mockResolvedValue({ data: {} });

      await expect(store.getSiteSettings()).resolves.toBeUndefined();

      expect(store.settings).toEqual(before);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it("leaves state unchanged and logs when response data is missing", async () => {
      const store = useSettingStore();
      store.updateLogo({ logo: "https://example.com/initial-logo.png" });
      const before = {
        ...store.settings,
        labs: { ...store.settings.labs },
      };

      mockedAxios.mockResolvedValue({});

      await expect(store.getSiteSettings()).resolves.toBeUndefined();

      expect(store.settings).toEqual(before);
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
      expect(store.settings.googleAnalyticsId).toBe("G-123");
      expect(store.settings.isPoweredBy).toBe(false);
      expect(store.settings.allowSignup).toBe(false);
      expect(store.settings.developer_mode).toBe(true);
      expect(store.settings.hasValidLicense).toBe(true);
      expect(store.settings.labs).toEqual({
        voteOnBehalf: true,
        commentSpamModeration: true,
      });
      expect(store.get.title).toBe("Updated Title");
    });

    it("overwrites fields with falsy and null values instead of keeping previous ones", () => {
      const store = useSettingStore();
      // Fresh-store defaults are isPoweredBy/allowSignup: true and "" strings.
      store.updateSettings(
        makeSettings({
          title: null,
          description: null,
          logo: null,
          icon: null,
          accentColor: null,
          googleAnalyticsId: null,
          isPoweredBy: false,
          allowSignup: false,
          developer_mode: false,
          hasValidLicense: false,
          oidcLogin: false,
          labs: { voteOnBehalf: false, commentSpamModeration: false },
        }),
      );

      expect(store.settings.title).toBeNull();
      expect(store.settings.description).toBeNull();
      expect(store.settings.logo).toBeNull();
      expect(store.settings.icon).toBeNull();
      expect(store.settings.accentColor).toBeNull();
      expect(store.settings.googleAnalyticsId).toBeNull();
      expect(store.settings.isPoweredBy).toBe(false);
      expect(store.settings.allowSignup).toBe(false);
      expect(store.settings.developer_mode).toBe(false);
      expect(store.settings.hasValidLicense).toBe(false);
      expect(store.settings.oidcLogin).toBe(false);
      expect(store.labs).toEqual({
        voteOnBehalf: false,
        commentSpamModeration: false,
      });
    });
  });

  describe("updateLabs", () => {
    it("merges into settings.labs without touching other settings or labs flags", () => {
      const store = useSettingStore();
      store.updateSettings(
        makeSettings({
          title: "Kept Title",
          labs: { voteOnBehalf: true, commentSpamModeration: true },
        }),
      );

      store.updateLabs({ voteOnBehalf: false });

      // commentSpamModeration is preserved when only voteOnBehalf changes.
      expect(store.settings.labs).toEqual({
        voteOnBehalf: false,
        commentSpamModeration: true,
      });
      expect(store.labs).toEqual({
        voteOnBehalf: false,
        commentSpamModeration: true,
      });
      expect(store.settings.title).toBe("Kept Title");
      expect(store.settings.logo).toBe("https://example.com/logo.png");
    });

    it("updates commentSpamModeration without touching voteOnBehalf", () => {
      const store = useSettingStore();
      store.updateSettings(
        makeSettings({
          title: "Kept Title",
          labs: { voteOnBehalf: true, commentSpamModeration: true },
        }),
      );

      store.updateLabs({ commentSpamModeration: false });

      expect(store.settings.labs).toEqual({
        voteOnBehalf: true,
        commentSpamModeration: false,
      });
      expect(store.labs).toEqual({
        voteOnBehalf: true,
        commentSpamModeration: false,
      });
      expect(store.get.labs).toEqual(store.settings.labs);
      expect(store.settings.title).toBe("Kept Title");
    });
  });

  describe("updateLogo", () => {
    it("sets only the logo", () => {
      const store = useSettingStore();
      store.updateSettings(
        makeSettings({
          title: "Kept Title",
          logo: "https://example.com/old-logo.png",
          labs: { voteOnBehalf: true, commentSpamModeration: true },
        }),
      );

      store.updateLogo({ logo: "https://example.com/new-logo.png" });

      expect(store.settings.logo).toBe("https://example.com/new-logo.png");
      expect(store.get.logo).toBe("https://example.com/new-logo.png");
      expect(store.settings.title).toBe("Kept Title");
      expect(store.settings.description).toBe("Fetched description");
      expect(store.settings.labs).toEqual({
        voteOnBehalf: true,
        commentSpamModeration: true,
      });
    });

    it("clears the logo when given an empty string", () => {
      const store = useSettingStore();
      store.updateSettings(
        makeSettings({
          title: "Kept Title",
          logo: "https://example.com/old-logo.png",
        }),
      );

      store.updateLogo({ logo: "" });

      expect(store.settings.logo).toBe("");
      expect(store.get.logo).toBe("");
      expect(store.settings.title).toBe("Kept Title");
    });
  });

  describe("getters", () => {
    it("get and labs reflect updateSettings, updateLabs and updateLogo mutations", () => {
      const store = useSettingStore();

      store.updateSettings(
        makeSettings({
          labs: { voteOnBehalf: true, commentSpamModeration: false },
        }),
      );
      expect(store.get).toEqual(store.settings);
      expect(store.labs).toEqual({
        voteOnBehalf: true,
        commentSpamModeration: false,
      });

      store.updateLabs({ commentSpamModeration: true });
      expect(store.labs).toEqual({
        voteOnBehalf: true,
        commentSpamModeration: true,
      });
      expect(store.get.labs).toEqual(store.labs);

      store.updateLogo({ logo: "https://example.com/new-logo.png" });
      expect(store.get.logo).toBe("https://example.com/new-logo.png");
    });
  });
});
