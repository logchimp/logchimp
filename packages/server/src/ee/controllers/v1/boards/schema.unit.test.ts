import { describe, expect, test } from "vitest";
import * as v from "valibot";

import { BOARD_NAME_MAX_LENGTH } from "../../../constants";
import {
  createBoardEERequestBodySchema,
  updateBoardEERequestBodySchema,
} from "./schema";

const parseCreate = (body: unknown) =>
  v.safeParse(createBoardEERequestBodySchema, body);

const parseUpdate = (body: unknown) =>
  v.safeParse(updateBoardEERequestBodySchema, body);

const issueMessages = (result: {
  issues?: readonly { message: string }[];
}): string[] => result.issues?.map((issue) => issue.message) ?? [];

const expectFailureWith = (
  result: { success: boolean; issues?: readonly { message: string }[] },
  message: string,
) => {
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(issueMessages(result)).toContain(message);
  }
};

describe("createBoardEERequestBodySchema", () => {
  describe("color", () => {
    test("accepts hex color without hash", () => {
      const result = parseCreate({ color: "ff00aa" });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.color).toBe("ff00aa");
      }
    });

    test("rejects hex color with hash prefix", () => {
      expectFailureWith(
        parseCreate({ color: "#ff00aa" }),
        "INVALID_HEX_COLOR_CODE",
      );
    });
  });

  describe("name", () => {
    test("accepts name at BOARD_NAME_MAX_LENGTH", () => {
      const result = parseCreate({ name: "a".repeat(BOARD_NAME_MAX_LENGTH) });

      expect(result.success).toBe(true);
    });

    test("rejects name longer than BOARD_NAME_MAX_LENGTH", () => {
      const result = parseCreate({
        name: "a".repeat(BOARD_NAME_MAX_LENGTH + 1),
      });

      expectFailureWith(result, "NAME_MAX_LENGTH");
    });
  });

  describe("url", () => {
    test("slugifies url via sanitiseURL", () => {
      const result = parseCreate({ url: "My Board!" });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.url).toBe("my-board");
      }
    });
  });

  describe("view_voters and display", () => {
    test.each(["view_voters", "display"] as const)(
      "rejects non-boolean %s",
      (field) => {
        expectFailureWith(parseCreate({ [field]: "true" }), "BOOLEAN_EXPECTED");
        expectFailureWith(parseCreate({ [field]: 1 }), "BOOLEAN_EXPECTED");
      },
    );

    test.each(["view_voters", "display"] as const)(
      "accepts boolean %s",
      (field) => {
        const result = parseCreate({ [field]: true });

        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.output[field]).toBe(true);
        }
      },
    );
  });
});

describe("updateBoardEERequestBodySchema", () => {
  describe("name", () => {
    test("rejects missing name", () => {
      expectFailureWith(parseUpdate({}), "BOARD_NAME_MISSING");
    });

    test.each(["", "   "])("rejects blank name %j", (name) => {
      expectFailureWith(parseUpdate({ name }), "BOARD_NAME_MISSING");
    });

    test("accepts a valid name", () => {
      const result = parseUpdate({ name: "My Board" });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.name).toBe("My Board");
      }
    });
  });

  describe("url", () => {
    test.each(["", "   "])("rejects blank url %j", (url) => {
      expectFailureWith(
        parseUpdate({ name: "My Board", url }),
        "BOARD_URL_MISSING",
      );
    });

    test("slugifies url via sanitiseURL", () => {
      const result = parseUpdate({ name: "My Board", url: "My Board!" });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.url).toBe("my-board");
      }
    });
  });

  describe("color", () => {
    test("accepts hex color without hash", () => {
      const result = parseUpdate({ name: "My Board", color: "ff00aa" });

      expect(result.success).toBe(true);
    });

    test("rejects hex color with hash prefix", () => {
      expectFailureWith(
        parseUpdate({ name: "My Board", color: "#ff00aa" }),
        "INVALID_HEX_COLOR_CODE",
      );
    });
  });

  describe("view_voters and display", () => {
    test.each(["view_voters", "display"] as const)(
      "rejects non-boolean %s",
      (field) => {
        expectFailureWith(
          parseUpdate({ name: "My Board", [field]: "true" }),
          "BOOLEAN_EXPECTED",
        );
        expectFailureWith(
          parseUpdate({ name: "My Board", [field]: 1 }),
          "BOOLEAN_EXPECTED",
        );
      },
    );
  });
});
