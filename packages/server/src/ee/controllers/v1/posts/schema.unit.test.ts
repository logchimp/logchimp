import { describe, expect, test } from "vitest";
import * as v from "valibot";

import {
  createPostEERequestBodySchema,
  updatePostEERequestBodySchema,
} from "./schema";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

const parseCreate = (body: unknown) =>
  v.safeParse(createPostEERequestBodySchema, body);

const parseUpdate = (body: unknown) =>
  v.safeParse(updatePostEERequestBodySchema, body);

describe("createPostEERequestBodySchema", () => {
  test("passes through a valid UUID boardId", () => {
    const result = parseCreate({ boardId: VALID_UUID });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.boardId).toBe(VALID_UUID);
  });

  test("passes through a null boardId", () => {
    const result = parseCreate({ boardId: null });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.boardId).toBeNull();
  });

  test("converts an invalid boardId to null via validUUID", () => {
    const result = parseCreate({ boardId: "not-a-uuid" });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.boardId).toBeNull();
  });

  test("inherited CE fields still apply: absent title becomes 'new idea'", () => {
    const result = parseCreate({});

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.title).toBe("new idea");
  });
});

describe("updatePostEERequestBodySchema", () => {
  test("accepts roadmapId and roadmap.notifyVoters", () => {
    const body = {
      title: "Updated idea",
      roadmapId: "roadmap-1",
      roadmap: { notifyVoters: true },
    };
    const result = parseUpdate(body);

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.roadmapId).toBe("roadmap-1");
    expect(result.output.roadmap).toEqual({ notifyVoters: true });
  });

  test.each(["true", 1, null])(
    "rejects non-boolean roadmap.notifyVoters %j",
    (notifyVoters) => {
      const result = parseUpdate({
        title: "Updated idea",
        roadmap: { notifyVoters },
      });

      expect(result.success).toBe(false);
    },
  );

  test("rejects an empty title with POST_TITLE_MISSING", () => {
    const result = parseUpdate({ title: "" });

    expect(result.success).toBe(false);
    if (result.success) {
      throw new Error("expected parse to fail");
    }
    expect(result.issues[0].message).toBe("POST_TITLE_MISSING");
  });

  test("passes through a valid UUID boardId", () => {
    const result = parseUpdate({ title: "Updated idea", boardId: VALID_UUID });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.boardId).toBe(VALID_UUID);
  });

  test("accepts a null boardId", () => {
    const result = parseUpdate({ title: "Updated idea", boardId: null });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.boardId).toBeNull();
  });

  test("accepts an omitted boardId", () => {
    const result = parseUpdate({ title: "Updated idea" });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.boardId).toBeUndefined();
  });

  test("accepts a null roadmapId", () => {
    const result = parseUpdate({ title: "Updated idea", roadmapId: null });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.roadmapId).toBeNull();
  });

  test("accepts an omitted roadmapId", () => {
    const result = parseUpdate({ title: "Updated idea" });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.roadmapId).toBeUndefined();
  });

  test("accepts an omitted roadmap", () => {
    const result = parseUpdate({ title: "Updated idea" });

    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(JSON.stringify(result.issues));
    }
    expect(result.output.roadmap).toBeUndefined();
  });

  test("rejects an empty roadmap object missing notifyVoters", () => {
    const result = parseUpdate({ title: "Updated idea", roadmap: {} });

    expect(result.success).toBe(false);
    if (result.success) {
      throw new Error("expected parse to fail");
    }
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].path?.[0]?.key).toBe("roadmap");
  });
});
