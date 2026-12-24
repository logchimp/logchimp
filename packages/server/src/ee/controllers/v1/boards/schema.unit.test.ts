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
  test("passes an empty body with every field absent", () => {
    const result = parseCreate({});

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({});
    }
  });

  test("rejects a non-object body", () => {
    expect(parseCreate(undefined).success).toBe(false);
    expect(parseCreate(null).success).toBe(false);
  });

  test("strips unknown keys", () => {
    const result = parseCreate({ name: "My Board", bogus: 1 });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ name: "My Board" });
    }
  });

  describe("color", () => {
    test("accepts hex color without hash", () => {
      const result = parseCreate({ color: "ff00aa" });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.color).toBe("ff00aa");
      }
    });

    test.each(["fff", "ffff", "FFF", "FF00AA", "aabbcc"])(
      "accepts %j (3, 4 or 6 hex digits, any case)",
      (color) => {
        expect(parseCreate({ color }).success).toBe(true);
      },
    );

    test("rejects hex color with hash prefix", () => {
      expectFailureWith(
        parseCreate({ color: "#ff00aa" }),
        "INVALID_HEX_COLOR_CODE",
      );
    });

    test.each(["", "fffff", "fffffff", "ffffffff", "gggggg", " ff00aa"])(
      "rejects invalid hex color %j",
      (color) => {
        expectFailureWith(parseCreate({ color }), "INVALID_HEX_COLOR_CODE");
      },
    );

    test.each([null, 123])("rejects non-string color %j", (color) => {
      expect(parseCreate({ color }).success).toBe(false);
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

    test("passes through a null name", () => {
      const result = parseCreate({ name: null });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.name).toBeNull();
      }
    });

    test.each(["", "   "])("accepts blank name %j trimmed to empty", (name) => {
      const result = parseCreate({ name });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.name).toBe("");
      }
    });

    test("trims a valid name", () => {
      const result = parseCreate({ name: "  My Board  " });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.name).toBe("My Board");
      }
    });

    test("counts code points, not UTF-16 units, towards the limit", () => {
      const atLimit = parseCreate({
        name: `${"a".repeat(BOARD_NAME_MAX_LENGTH - 1)}\u{1F600}`,
      });
      const overLimit = parseCreate({
        name: "\u{1F600}".repeat(BOARD_NAME_MAX_LENGTH + 1),
      });

      expect(atLimit.success).toBe(true);
      expectFailureWith(overLimit, "NAME_MAX_LENGTH");
    });

    test("rejects a non-string name", () => {
      expect(parseCreate({ name: 123 }).success).toBe(false);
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

    test("passes through a null url", () => {
      const result = parseCreate({ url: null });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.url).toBeNull();
      }
    });

    test.each(["", "   ", "!!!"])(
      "accepts url %j that sanitises to empty",
      (url) => {
        const result = parseCreate({ url });

        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.output.url).toBe("");
        }
      },
    );

    test("rejects a non-string url", () => {
      expect(parseCreate({ url: 123 }).success).toBe(false);
    });
  });

  describe("view_voters and display", () => {
    test.each(["view_voters", "display"] as const)(
      "rejects non-boolean %s",
      (field) => {
        expectFailureWith(parseCreate({ [field]: "true" }), "BOOLEAN_EXPECTED");
        expectFailureWith(parseCreate({ [field]: 1 }), "BOOLEAN_EXPECTED");
        expectFailureWith(parseCreate({ [field]: null }), "BOOLEAN_EXPECTED");
      },
    );

    test.each(["view_voters", "display"] as const)(
      "accepts boolean %s",
      (field) => {
        for (const value of [true, false]) {
          const result = parseCreate({ [field]: value });

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.output[field]).toBe(value);
          }
        }
      },
    );
  });
});

describe("updateBoardEERequestBodySchema", () => {
  test("rejects a non-object body", () => {
    expect(parseUpdate(undefined).success).toBe(false);
  });

  describe("name", () => {
    test("rejects missing name", () => {
      expectFailureWith(parseUpdate({}), "BOARD_NAME_MISSING");
    });

    test.each(["", "   ", "\t\n "])("rejects blank name %j", (name) => {
      expectFailureWith(parseUpdate({ name }), "BOARD_NAME_MISSING");
    });

    test.each([null, 123])(
      "rejects non-string name %j as BOARD_NAME_MISSING",
      (name) => {
        expectFailureWith(parseUpdate({ name }), "BOARD_NAME_MISSING");
      },
    );

    test("accepts a valid name", () => {
      const result = parseUpdate({ name: "My Board" });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.name).toBe("My Board");
      }
    });

    test("trims a valid name", () => {
      const result = parseUpdate({ name: "  My Board  " });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.output.name).toBe("My Board");
      }
    });

    test("accepts name at BOARD_NAME_MAX_LENGTH", () => {
      const result = parseUpdate({
        name: "a".repeat(BOARD_NAME_MAX_LENGTH),
      });

      expect(result.success).toBe(true);
    });

    test("rejects name longer than BOARD_NAME_MAX_LENGTH", () => {
      expectFailureWith(
        parseUpdate({ name: "a".repeat(BOARD_NAME_MAX_LENGTH + 1) }),
        "NAME_MAX_LENGTH",
      );
    });

    test("counts code points, not UTF-16 units, towards the limit", () => {
      const result = parseUpdate({
        name: `${"a".repeat(BOARD_NAME_MAX_LENGTH - 1)}\u{1F600}`,
      });

      expect(result.success).toBe(true);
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

    test("absent url stays untouched", () => {
      const result = parseUpdate({ name: "My Board" });

      expect(result.success).toBe(true);
      if (result.success) {
        expect("url" in (result.output as object)).toBe(false);
      }
    });

    test.each([null, 123])(
      "rejects non-string url %j as BOARD_URL_MISSING",
      (url) => {
        expectFailureWith(
          parseUpdate({ name: "My Board", url }),
          "BOARD_URL_MISSING",
        );
      },
    );

    test.each(["!!!", "---"])(
      "rejects url %j that sanitises to empty",
      (url) => {
        expectFailureWith(
          parseUpdate({ name: "My Board", url }),
          "BOARD_URL_MISSING",
        );
      },
    );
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

    test.each(["fff", "ffff", "FFF", "FF00AA"])(
      "accepts %j (3, 4 or 6 hex digits, any case)",
      (color) => {
        expect(parseUpdate({ name: "My Board", color }).success).toBe(true);
      },
    );

    test.each(["", "fffff", "ffffffff", "gggggg"])(
      "rejects invalid hex color %j",
      (color) => {
        expectFailureWith(
          parseUpdate({ name: "My Board", color }),
          "INVALID_HEX_COLOR_CODE",
        );
      },
    );

    test.each([null, 123])("rejects non-string color %j", (color) => {
      expect(parseUpdate({ name: "My Board", color }).success).toBe(false);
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
        expectFailureWith(
          parseUpdate({ name: "My Board", [field]: null }),
          "BOOLEAN_EXPECTED",
        );
      },
    );

    test.each(["view_voters", "display"] as const)(
      "accepts boolean %s",
      (field) => {
        for (const value of [true, false]) {
          const result = parseUpdate({ name: "My Board", [field]: value });

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.output[field]).toBe(value);
          }
        }
      },
    );
  });
});
