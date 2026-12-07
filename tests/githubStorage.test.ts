import { describe, expect, it } from "vitest";
import type { GitHubSubmission } from "@/shared/githubTypes";
import {
  GitHubStorage,
  type ExtensionStorageArea,
  requireAuth,
} from "@/background/github/storage";

function createStorageArea() {
  const values = new Map<string, unknown>();
  const area: ExtensionStorageArea = {
    async get(keys) {
      const requested = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(requested.flatMap((key) =>
        values.has(key) ? [[key, values.get(key)]] : [],
      ));
    },
    async set(items) {
      for (const [key, value] of Object.entries(items)) values.set(key, value);
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) values.delete(key);
    },
  };
  return { area, values };
}

function submission(id: string): GitHubSubmission {
  return {
    id,
    title: "Two Sum",
    slug: "two-sum",
    url: "https://leetcode.com/problems/two-sum/",
    language: "Python3",
    sourceCode: "class Solution: pass",
    difficulty: null,
    submittedAt: Number(id),
  };
}

describe("GitHub extension storage", () => {
  it("preserves pending submissions across popup reopen and removes only a dismissed item", async () => {
    const local = createStorageArea();
    const session = createStorageArea();
    const firstPopup = new GitHubStorage(local.area, session.area);
    await Promise.all([
      firstPopup.savePendingSubmission(submission("1")),
      firstPopup.savePendingSubmission(submission("2")),
    ]);

    const reopenedPopup = new GitHubStorage(local.area, session.area);
    expect((await reopenedPopup.getPendingSubmission())?.id).toBe("1");
    expect((await reopenedPopup.getPendingSubmission("2"))?.id).toBe("2");
    expect(await reopenedPopup.getPendingSubmission("missing")).toBeNull();
    await reopenedPopup.removePendingSubmission("1");
    expect((await firstPopup.getPendingSubmission())?.id).toBe("2");
  });

  it("deduplicates repeated accepted events and caps the pending queue", async () => {
    const local = createStorageArea();
    const storage = new GitHubStorage(local.area, createStorageArea().area);
    await storage.savePendingSubmission(submission("1"));
    await storage.savePendingSubmission(submission("1"));
    await Promise.all([
      storage.savePendingSubmission(submission("2")),
      storage.savePendingSubmission(submission("3")),
      storage.savePendingSubmission(submission("4")),
      storage.savePendingSubmission(submission("5")),
    ]);

    await expect(storage.savePendingSubmission(submission("6"))).rejects.toMatchObject({ code: "conflict" });
    expect(local.values.get("pendingSubmission")).toHaveLength(5);
  });

  it("preserves optional complexity fields in pending submissions", async () => {
    const storage = new GitHubStorage(createStorageArea().area, createStorageArea().area);
    const value = {
      ...submission("1"),
      timeComplexity: "O(n log n)",
      spaceComplexity: "O(1)",
    };

    await storage.savePendingSubmission(value);

    expect(await storage.getPendingSubmission("1")).toEqual(value);
  });

  it("reports disconnected GitHub authentication without revealing credentials", () => {
    expect(() => requireAuth(null)).toThrowError(
      expect.objectContaining({ code: "not_connected" }),
    );
  });
});
