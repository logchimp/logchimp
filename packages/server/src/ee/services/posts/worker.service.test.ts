import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IPostRoadmapChangeEvent } from "./types";

const { mockCountChain, mockSelectChain, mockSendPostRoadmapChangeMail } =
  vi.hoisted(() => ({
    mockCountChain: {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      first: vi.fn(),
    },
    mockSelectChain: {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn(),
    },
    mockSendPostRoadmapChangeMail: vi.fn(),
  }));

vi.mock("../../../database", () => ({
  default: {
    count: vi.fn(() => mockCountChain),
    select: vi.fn(() => mockSelectChain),
  },
}));

vi.mock("../../worker/tasks/mail", () => ({
  mailQueue: {
    sendPostRoadmapChangeMail: mockSendPostRoadmapChangeMail,
  },
}));

vi.mock("../../../utils/logchimpConfig", () => ({
  configManager: {
    getConfig: () => ({
      webUrl: "https://feedback.example.com",
    }),
  },
}));

import { postRoadmapChangeEvent } from "./worker.service";

describe("postRoadmapChangeEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends voter emails using the immutable payload without querying posts or roadmaps", async () => {
    mockCountChain.first.mockResolvedValue({ count: "2" });
    mockSelectChain.limit.mockResolvedValue([
      {
        name: "Alice",
        email: "alice@example.com",
        username: "alice",
        voteId: "vote-1",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        name: null,
        email: "bob@example.com",
        username: "bob_dev",
        voteId: "vote-2",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);

    const payload: IPostRoadmapChangeEvent = {
      postId: "post-123",
      roadmapId: "roadmap-planned",
      postTitle: "Add Dark Mode",
      postSlug: "add-dark-mode-abc123",
      postDescription: "Support dark theme across the dashboard.",
      roadmapTitle: "Planned",
      roadmapColor: "#3b82f6",
    };

    await postRoadmapChangeEvent(payload);

    expect(mockSelectChain.from).toHaveBeenCalledWith("votes as v");
    expect(mockSelectChain.from).not.toHaveBeenCalledWith("posts as p");
    expect(mockSendPostRoadmapChangeMail).toHaveBeenCalledTimes(1);
    expect(mockSendPostRoadmapChangeMail).toHaveBeenCalledWith([
      {
        displayName: "Alice",
        recipientEmail: "alice@example.com",
        postUrl: "https://feedback.example.com/posts/add-dark-mode-abc123",
        postTitle: "Add Dark Mode",
        postDescription: "Support dark theme across the dashboard.",
        roadmapTitle: "Planned",
        roadmapColor: "#3b82f6",
      },
      {
        displayName: "bob_dev",
        recipientEmail: "bob@example.com",
        postUrl: "https://feedback.example.com/posts/add-dark-mode-abc123",
        postTitle: "Add Dark Mode",
        postDescription: "Support dark theme across the dashboard.",
        roadmapTitle: "Planned",
        roadmapColor: "#3b82f6",
      },
    ]);
  });

  it("preserves separate roadmap details when the same post moves roadmaps multiple times", async () => {
    const voters = [
      {
        name: "Alice",
        email: "alice@example.com",
        username: "alice",
        voteId: "vote-1",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];
    mockCountChain.first.mockResolvedValue({ count: "1" });
    mockSelectChain.limit.mockResolvedValue(voters);

    const firstEvent: IPostRoadmapChangeEvent = {
      postId: "post-123",
      roadmapId: "roadmap-planned",
      postTitle: "Add Dark Mode",
      postSlug: "add-dark-mode-abc123",
      postDescription: "Initial description",
      roadmapTitle: "Planned",
      roadmapColor: "#3b82f6",
    };

    const secondEvent: IPostRoadmapChangeEvent = {
      postId: "post-123",
      roadmapId: "roadmap-in-progress",
      postTitle: "Add Dark Mode (Updated)",
      postSlug: "add-dark-mode-updated-abc123",
      postDescription: "Updated description",
      roadmapTitle: "In Progress",
      roadmapColor: "#f59e0b",
    };

    await postRoadmapChangeEvent(firstEvent);
    await postRoadmapChangeEvent(secondEvent);

    expect(mockSendPostRoadmapChangeMail).toHaveBeenCalledTimes(2);
    expect(mockSendPostRoadmapChangeMail).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({
        postUrl: "https://feedback.example.com/posts/add-dark-mode-abc123",
        postTitle: "Add Dark Mode",
        roadmapTitle: "Planned",
        roadmapColor: "#3b82f6",
      }),
    ]);
    expect(mockSendPostRoadmapChangeMail).toHaveBeenNthCalledWith(2, [
      expect.objectContaining({
        postUrl:
          "https://feedback.example.com/posts/add-dark-mode-updated-abc123",
        postTitle: "Add Dark Mode (Updated)",
        roadmapTitle: "In Progress",
        roadmapColor: "#f59e0b",
      }),
    ]);
  });

  it("does not enqueue emails when the post has no voters", async () => {
    mockCountChain.first.mockResolvedValue({ count: "0" });

    await postRoadmapChangeEvent({
      postId: "post-123",
      roadmapId: "roadmap-planned",
      postTitle: "Add Dark Mode",
      postSlug: "add-dark-mode-abc123",
      postDescription: "",
      roadmapTitle: "Planned",
      roadmapColor: "#3b82f6",
    });

    expect(mockSendPostRoadmapChangeMail).not.toHaveBeenCalled();
    expect(mockSelectChain.from).not.toHaveBeenCalled();
  });
});
