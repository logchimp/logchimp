import { describe, expect, test } from "vitest";
import * as v from "valibot";

import {
  createPostRequestBodySchema,
  updatePostRequestBodySchema,
} from "./schema";

const parseCreate = (body: unknown) =>
  v.safeParse(createPostRequestBodySchema, body);

const parseUpdate = (body: unknown) =>
  v.safeParse(updatePostRequestBodySchema, body);

describe("createPostRequestBodySchema", () => {
  describe("title", () => {
    test("absent title defaults to new idea", () => {
      const result = parseCreate({});

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "new idea",
        contentMarkdown: null,
      });
    });

    test.each([
      "",
      "   ",
      "\t\n ",
      "<!--<script>alert(1)</script>-->",
      "  <!--<script>alert(1)</script>-->  ",
    ])("whitespace/XSS-only title %j falls back to new idea", (title) => {
      const result = parseCreate({ title });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "new idea",
        contentMarkdown: null,
      });
    });

    test("title is XSS-stripped and trimmed", () => {
      const result = parseCreate({
        title: '  Hello <img src=x onerror="alert(1)">  ',
      });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "Hello <img src>",
        contentMarkdown: null,
      });
    });

    test("valid title is trimmed", () => {
      const result = parseCreate({ title: "  My idea  " });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "My idea",
        contentMarkdown: null,
      });
    });
  });

  describe("contentMarkdown", () => {
    test.each([null, "", "   "])("%j becomes null", (contentMarkdown) => {
      const result = parseCreate({ contentMarkdown });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "new idea",
        contentMarkdown: null,
      });
    });

    test("absent contentMarkdown defaults to null", () => {
      const result = parseCreate({ title: "My idea" });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "My idea",
        contentMarkdown: null,
      });
    });

    test("contentMarkdown is stripped and trimmed", () => {
      const result = parseCreate({
        contentMarkdown:
          "  Content with <img src=x onerror=alert(1)> injection  ",
      });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "new idea",
        contentMarkdown: "Content with <img src> injection",
      });
    });
  });
});

describe("updatePostRequestBodySchema", () => {
  describe("title", () => {
    test("missing title fails with POST_TITLE_MISSING", () => {
      const result = parseUpdate({});

      expect(result.success).toBe(false);
      expect(result.issues?.[0].message).toBe("POST_TITLE_MISSING");
    });

    test.each(["", "   "])(
      "empty/whitespace title %j fails with POST_TITLE_MISSING",
      (title) => {
        const result = parseUpdate({ title });

        expect(result.success).toBe(false);
        expect(result.issues?.[0].message).toBe("POST_TITLE_MISSING");
      },
    );

    test("valid title passes through", () => {
      const result = parseUpdate({ title: "My idea" });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ title: "My idea" });
    });

    test("valid title is trimmed", () => {
      const result = parseUpdate({ title: "  My idea  " });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ title: "My idea" });
    });
  });

  describe("contentMarkdown", () => {
    test("null passes through", () => {
      const result = parseUpdate({ title: "My idea", contentMarkdown: null });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "My idea",
        contentMarkdown: null,
      });
    });

    test("absent contentMarkdown stays untouched", () => {
      const result = parseUpdate({ title: "My idea" });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ title: "My idea" });
      expect("contentMarkdown" in (result.output as object)).toBe(false);
    });

    test("contentMarkdown is trimmed", () => {
      const result = parseUpdate({
        title: "My idea",
        contentMarkdown: "  Some markdown  ",
      });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({
        title: "My idea",
        contentMarkdown: "Some markdown",
      });
    });
  });
});
