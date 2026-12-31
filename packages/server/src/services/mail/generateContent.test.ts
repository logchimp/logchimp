import { beforeEach, describe, expect, it, vi } from "vitest";
import { faker } from "@faker-js/faker";

vi.mock("../../utils/logger", () => ({
  default: {
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

// Keep the real `readFile` for the filesystem-backed tests, but make it
// mockable so the non-string file-content branch can be exercised.
vi.mock("../../helpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../helpers")>();
  return { ...actual, readFile: vi.fn(actual.readFile) };
});

import { generateContent } from "./generateContent";
import { LOGCHIMP_FALLBACK_BRAND_COLOR } from "../../constants";
import { readFile } from "../../helpers";
import logger from "../../utils/logger";

describe("generateContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it.each([
    "invalid-template",
    "definitely-missing-template",
    "auth/missing-template",
    "",
  ])(
    "should return undefined and log an error for missing template %j",
    async (templateName) => {
      const result = await generateContent(templateName, {
        recipientEmail: faker.internet.email(),
        url: "https://test.com",
        domain: "test.com",
        resetLink: "https://test.com/reset",
        siteTitle: "Test",
        brandColor: "#000",
        siteLogo: "https://test.com/logo.png",
      });

      expect(result).toBeUndefined();
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith({
        message: expect.objectContaining({ code: "ENOENT" }),
      });
      expect(logger.info).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
    },
  );

  it("should not log an error for a valid template", async () => {
    const result = await generateContent("auth/email-password-reset", {
      recipientEmail: faker.internet.email(),
      url: "https://test.com",
      domain: "test.com",
      resetLink: "https://test.com/reset",
      siteTitle: "Test",
      brandColor: "#000",
      siteLogo: "https://test.com/logo.png",
    });

    expect(result).toBeDefined();
    expect(logger.error).not.toHaveBeenCalled();
  });

  const customColor = "#ff6600";
  [
    {
      title: "should handle different site colors",
      brandColor: customColor,
      expectedColor: customColor,
    },
    {
      title: "should use fallback brand color when brandColor is not provided",
      brandColor: undefined,
      expectedColor: LOGCHIMP_FALLBACK_BRAND_COLOR,
    },
    {
      title:
        "should use fallback brand color when brandColor is an empty string",
      brandColor: "",
      expectedColor: LOGCHIMP_FALLBACK_BRAND_COLOR,
    },
    // TODO: Add support for invalid color fallback in the logic
    {
      title: "should handle invalid color (unsupported)",
      brandColor: "#invalid-color",
      skip: true,
    },
  ].map(({ title, brandColor, expectedColor, skip }) =>
    it(title, async (t) => {
      if (skip) t.skip();

      const result = await generateContent("auth/email-password-reset", {
        recipientEmail: faker.internet.email(),
        url: "https://test.com",
        domain: "test.com",
        resetLink: "https://test.com/reset",
        siteTitle: "Custom Site",
        brandColor,
        siteLogo: "https://test.com/logo.png",
      });

      expect(result?.html).toContain(`background-color: ${expectedColor}`);
    }),
  );

  it("should generate plain text version", async () => {
    const result = await generateContent("auth/email-password-reset", {
      recipientEmail: faker.internet.email(),
      url: "https://test.com",
      domain: "test.com",
      resetLink: "https://test.com/reset",
      siteTitle: "Test",
      brandColor: "#000",
      siteLogo: "https://test.com/logo.png",
    });

    expect(result?.text).toBeDefined();
    expect(result?.text).toContain("Reset password");
    expect(result?.text).toContain("test.com");
  });

  describe("Password Reset Email", () => {
    it("should generate email with correct dynamic values", async () => {
      const DOMAIN = "example.com";
      const mockData = {
        recipientEmail: faker.internet.email(),
        url: `https://${DOMAIN}`,
        domain: DOMAIN,
        resetLink: `https://${DOMAIN}/reset?token=abc123`,
        siteTitle: "Test Site",
        brandColor: LOGCHIMP_FALLBACK_BRAND_COLOR,
        siteLogo: `https://${DOMAIN}/logo.png`,
      };

      const result = await generateContent(
        "auth/email-password-reset",
        mockData,
      );

      expect(result).toBeDefined();
      expect(result?.html).toContain(mockData.resetLink);
      expect(result?.html).toContain(mockData.siteTitle);
      expect(result?.html).toContain(
        `background-color: ${mockData.brandColor}`,
      );
      expect(result?.html).toContain(`src="${mockData.siteLogo}"`);
      expect(result?.html).toContain(`href="${mockData.url}"`);
      expect(result?.text).toContain(mockData.domain);
    });
  });

  describe("Account verification email", () => {
    const DOMAIN = "example.com";

    it("should generate email with correct dynamic values", async () => {
      const mockData = {
        recipientEmail: faker.internet.email(),
        url: `https://${DOMAIN}`,
        domain: DOMAIN,
        verificationLink: `https://${DOMAIN}/email-verify?token=abc123`,
        siteTitle: "Test Site",
        brandColor: LOGCHIMP_FALLBACK_BRAND_COLOR,
        siteLogo: `https://${DOMAIN}/logo.png`,
      };

      const result = await generateContent(
        "auth/email-account-verification",
        mockData,
      );

      expect(result).toBeDefined();
      expect(result?.html).toContain(mockData.verificationLink);
      expect(result?.html).toContain(mockData.siteTitle);
      expect(result?.html).toContain(
        `background-color: ${mockData.brandColor}`,
      );
      expect(result?.html).toContain(`src="${mockData.siteLogo}"`);
      expect(result?.html).toContain(`href="${mockData.url}"`);
      expect(result?.text).toContain(mockData.domain);
      expect(result?.text).toContain(mockData.verificationLink);
      expect(result?.text).toContain(mockData.siteTitle);
    });
  });

  describe("Post roadmap change notification email", () => {
    const DOMAIN = "example.com";

    it("should generate email with correct dynamic values", async () => {
      const mockData = {
        recipientEmail: faker.internet.email(),
        url: `https://${DOMAIN}`,
        domain: DOMAIN,
        siteTitle: "Test Site",
        brandColor: LOGCHIMP_FALLBACK_BRAND_COLOR,
        siteLogo: `https://${DOMAIN}/logo.png`,
        displayName: "Jane Doe",
        postUrl: `https://${DOMAIN}/posts/abc123`,
        postTitle: "Add dark mode",
        postDescription: "Please add a dark mode theme.",
        roadmapTitle: "In Progress",
        roadmapColor: "ff6600",
      };

      const result = await generateContent(
        "dashboard/post-roadmap-change-notification",
        mockData,
      );

      expect(result).toBeDefined();
      expect(result?.html).toContain(`href="${mockData.postUrl}"`);
      expect(result?.html).toContain(mockData.postTitle);
      expect(result?.html).toContain(mockData.postDescription);
      expect(result?.html).toContain(mockData.roadmapTitle);
      // Template renders the color as `#[[roadmapColor]]`.
      expect(result?.html).toContain(`color: #${mockData.roadmapColor}`);
      expect(result?.html).toContain(mockData.recipientEmail);
      expect(result?.html).toContain(`src="${mockData.siteLogo}"`);
      expect(result?.html).toContain(`href="${mockData.url}"`);
      // `fullYear` is only interpolated by this template; it must default
      // to the current year when not provided.
      expect(result?.html).toContain(
        `Copyright \u00a9 ${new Date().getFullYear()} ${mockData.siteTitle}`,
      );
      expect(result?.html).not.toContain("[[");
      expect(result?.text).toContain(mockData.postTitle);
      expect(result?.text).toContain(mockData.roadmapTitle);
      expect(result?.text).toContain(mockData.recipientEmail);
      expect(result?.text).toContain(String(new Date().getFullYear()));
    });

    it("should use the provided fullYear instead of the current year", async () => {
      const mockData = {
        recipientEmail: faker.internet.email(),
        url: `https://${DOMAIN}`,
        domain: DOMAIN,
        siteTitle: "Test Site",
        brandColor: LOGCHIMP_FALLBACK_BRAND_COLOR,
        siteLogo: `https://${DOMAIN}/logo.png`,
        displayName: "Jane Doe",
        postUrl: `https://${DOMAIN}/posts/abc123`,
        postTitle: "Add dark mode",
        postDescription: "Please add a dark mode theme.",
        roadmapTitle: "In Progress",
        roadmapColor: "ff6600",
        fullYear: 1999,
      };

      const result = await generateContent(
        "dashboard/post-roadmap-change-notification",
        mockData,
      );

      expect(result?.html).toContain("Copyright \u00a9 1999 Test Site");
      expect(result?.html).not.toContain(
        `Copyright \u00a9 ${new Date().getFullYear()}`,
      );
    });
  });

  describe("non-string file content", () => {
    it("should throw when readFile resolves to a non-string", async () => {
      vi.mocked(readFile).mockResolvedValueOnce(new Error("boom"));

      await expect(
        generateContent("auth/email-password-reset", {
          recipientEmail: faker.internet.email(),
          url: "https://test.com",
          domain: "test.com",
          resetLink: "https://test.com/reset",
          siteTitle: "Test",
          brandColor: "#000",
          siteLogo: "https://test.com/logo.png",
        }),
      ).rejects.toThrow(
        /file content empty \[file path: .*email-password-reset\.html\]/,
      );
      // The throw happens outside the try/catch that logs read errors.
      expect(logger.error).not.toHaveBeenCalled();
    });

    it("should render an empty string file as empty content", async () => {
      vi.mocked(readFile).mockResolvedValueOnce("");

      await expect(
        generateContent("auth/email-password-reset", {
          recipientEmail: faker.internet.email(),
          url: "https://test.com",
          domain: "test.com",
          resetLink: "https://test.com/reset",
          siteTitle: "Test",
          brandColor: "#000",
          siteLogo: "https://test.com/logo.png",
        }),
      ).resolves.toEqual({ html: "", text: "" });
    });
  });
});
