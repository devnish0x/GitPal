import { describe, expect, it, vi } from "vitest";
import {
  GitHubServiceError,
  type GitHubRepository,
  type GitHubSubmission,
} from "@/shared/githubTypes";
import { GitHubClient } from "@/background/github/client";
import { SyncService, validateSubmission } from "@/background/github/syncService";

const repository: GitHubRepository = {
  id: 1,
  full_name: "octocat/solutions",
  private: false,
  default_branch: "main",
  permissions: { push: true },
};

const submission: GitHubSubmission = {
  id: "two-sum:1:abc",
  title: "Two Sum",
  slug: "two-sum",
  url: "https://leetcode.com/problems/two-sum/",
  language: "Python3",
  sourceCode: "class Solution:\n    pass",
  difficulty: "Easy",
  submittedAt: 1,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function toBase64(content: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(content)));
}

async function hash(content: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("GitHub API client", () => {
  it("calls the injected fetch implementation with the global receiver", async () => {
    const fetchMock = vi.fn<typeof fetch>(function (this: unknown) {
      expect(this).toBe(globalThis);
      return Promise.resolve(jsonResponse({ login: "octocat" }));
    });

    await new GitHubClient(fetchMock).getUser("token");

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("requests a device code with only the requested scope and validates its response", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      device_code: "device-secret",
      user_code: "ABCD-EFGH",
      verification_uri: "https://github.com/login/device",
      expires_in: 900,
      interval: 5,
    }));
    const client = new GitHubClient(fetchMock);

    const authorization = await client.startDeviceAuthorization("public-client-id", ["public_repo"]);
    const request = fetchMock.mock.calls[0];
    const body = new URLSearchParams(String(request?.[1]?.body));

    expect(authorization.user_code).toBe("ABCD-EFGH");
    expect(String(request?.[0])).toBe("https://github.com/login/device/code");
    expect(body.get("client_id")).toBe("public-client-id");
    expect(body.get("scope")).toBe("public_repo");
    expect(body.has("client_secret")).toBe(false);
  });

  it("does not include credentials in errors when GitHub authorization has expired", async () => {
    const fetchMock: typeof fetch = async () => jsonResponse({ message: "Bad credentials" }, 401);
    const client = new GitHubClient(fetchMock);

    const error = await client.request("/user", "do-not-leak-this-token").catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(GitHubServiceError);
    expect((error as Error).message).toContain("GitHub authorization expired or was revoked");
    expect((error as Error).message).not.toContain("do-not-leak-this-token");
  });

  it("distinguishes pending and cancelled device authorization", async () => {
    const pendingFetch = vi.fn<typeof fetch>(async () => jsonResponse({ error: "authorization_pending" }));
    const pendingClient = new GitHubClient(pendingFetch);
    await expect(pendingClient.pollDeviceAuthorization("client", "device"))
      .resolves.toEqual({ status: "pending" });
    expect(String(pendingFetch.mock.calls[0]?.[0])).toBe("https://github.com/login/oauth/access_token");

    const cancelledClient = new GitHubClient(async () => jsonResponse({ error: "access_denied" }));
    await expect(cancelledClient.pollDeviceAuthorization("client", "device"))
      .rejects.toMatchObject({ code: "auth_cancelled" });
  });

  it("maps network, permission, and rate-limit errors to safe messages", async () => {
    const networkClient = new GitHubClient(async () => {
      throw new Error("transport details");
    });
    await expect(networkClient.request("/user", "token"))
      .rejects.toMatchObject({ code: "network", message: "Could not reach GitHub. Check your connection and try again." });

    const permissionClient = new GitHubClient(async () =>
      jsonResponse({ message: "Resource not accessible by integration" }, 403));
    await expect(permissionClient.request("/user", "token"))
      .rejects.toMatchObject({ code: "permission_denied" });

    const rateLimitClient = new GitHubClient(async () =>
      new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
        status: 403,
        headers: { "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "2000000000" },
      }));
    await expect(rateLimitClient.request("/user", "token"))
      .rejects.toMatchObject({ code: "rate_limited" });
  });
});

describe("GitHub synchronization", () => {
  it("creates managed solution and README files using staged Contents API updates", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let writeCount = 0;
    const submissionWithComments: GitHubSubmission = {
      ...submission,
      comments: "Try a hash map.\nCheck the target complement.",
      runtime: "45ms",
      memory: "16.2MB",
      timeComplexity: " \nO(n log n)\n ",
      spaceComplexity: "O(1)",
    };
    const fetchMock: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      if (init?.method !== "PUT") return jsonResponse({ message: "Not Found" }, 404);
      writeCount += 1;
      const name = url.endsWith("solution.py") ? "solution" : `put-${writeCount}`;
      return jsonResponse({
        content: { sha: name },
        commit: { html_url: "https://github.com/octocat/solutions/commit/example" },
      });
    };
    const service = new SyncService(new GitHubClient(fetchMock));

    const result = await service.upload(
      "token",
      repository,
      "main",
      submissionWithComments,
      new Date("2026-12-04T00:00:00Z"),
    );
    const writes = calls.filter((call) => call.init?.method === "PUT");
    const firstWrite = JSON.parse(String(writes[0]?.init?.body)) as { content: string; sha?: string };
    const solutionWrite = JSON.parse(String(writes[1]?.init?.body)) as { content: string; sha?: string };
    const finalReadmeWrite = JSON.parse(String(writes[2]?.init?.body)) as { content: string; sha?: string };

    expect(result.solutionPath).toBe("problems/two-sum/solution.py");
    expect(writes[0]?.url).toContain("README.md");
    expect(writes[1]?.url).toContain("solution.py");
    expect(atob(firstWrite.content)).toContain("sync-in-progress-sha256");
    expect(atob(firstWrite.content)).toContain("## LeetCode Submission Performance");
    expect(atob(firstWrite.content)).toContain("- **Runtime:** 45ms");
    expect(atob(firstWrite.content)).toContain("- **Memory:** 16.2MB");
    expect(atob(firstWrite.content)).toContain("## Complexity\n\n- **Time:** O(n log n)\n- **Space:** O(1)");
    expect(atob(firstWrite.content)).toContain("## Notes\n\nTry a hash map.  \nCheck the target complement.");
    expect(atob(solutionWrite.content)).toContain("class Solution:");
    expect(atob(finalReadmeWrite.content)).toContain("## Notes\n\nTry a hash map.  \nCheck the target complement.");
    expect(finalReadmeWrite.sha).toBe("put-1");
    expect(result.commitUrl).toContain("github.com/octocat/solutions/commit");
  });

  it("omits an empty notes section from the generated README", async () => {
    const readmes: string[] = [];
    const fetchMock: typeof fetch = async (input, init) => {
      if (init?.method !== "PUT") return jsonResponse({ message: "Not Found" }, 404);
      if (String(input).endsWith("README.md")) {
        const body = JSON.parse(String(init.body)) as { content: string };
        const bytes = Uint8Array.from(atob(body.content), (character) => character.charCodeAt(0));
        readmes.push(new TextDecoder().decode(bytes));
      }
      return jsonResponse({ content: { sha: `write-${readmes.length}` } });
    };
    const service = new SyncService(new GitHubClient(fetchMock));

    await service.upload("token", repository, "main", { ...submission, comments: " \n\t " });

    expect(readmes).toHaveLength(2);
    expect(readmes.every((readme) => !readme.includes("## Notes"))).toBe(true);
  });

  it("renders a single complexity value and omits the section when neither is set", async () => {
    const renderReadme = async (value: GitHubSubmission): Promise<string> => {
      let readme = "";
      const fetchMock: typeof fetch = async (input, init) => {
        if (init?.method !== "PUT") return jsonResponse({ message: "Not Found" }, 404);
        if (String(input).endsWith("README.md")) {
          const body = JSON.parse(String(init.body)) as { content: string };
          readme = atob(body.content);
        }
        return jsonResponse({ content: { sha: "write" } });
      };
      await new SyncService(new GitHubClient(fetchMock)).upload("token", repository, "main", value);
      return readme;
    };

    const timeOnlyReadme = await renderReadme({
      ...submission,
      timeComplexity: "  O(n)\n",
    });
    expect(timeOnlyReadme).toContain("## Complexity\n\n- **Time:** O(n)");
    expect(timeOnlyReadme).not.toContain("- **Space:**");

    const noComplexityReadme = await renderReadme(submission);
    expect(noComplexityReadme).not.toContain("## Complexity");
  });

  it("accepts optional complexity values and rejects values longer than 100 characters", () => {
    expect(() => validateSubmission({
      ...submission,
      timeComplexity: "O(n)",
      spaceComplexity: "O(1)",
    })).not.toThrow();
    expect(() => validateSubmission({ ...submission, timeComplexity: "O(n)" })).not.toThrow();
    expect(() => validateSubmission(submission)).not.toThrow();

    expect(() => validateSubmission({
      ...submission,
      timeComplexity: "x".repeat(101),
    })).toThrowError(expect.objectContaining({ code: "invalid_input" }));
    expect(() => validateSubmission({
      ...submission,
      spaceComplexity: "x".repeat(101),
    })).toThrowError(expect.objectContaining({ code: "invalid_input" }));
  });

  it("updates managed files with the existing GitHub SHAs", async () => {
    const oldSolution = "old solution\n";
    const oldReadme = [
      "<!-- Managed by GitPal -->",
      `<!-- solution-sha256: ${await hash(oldSolution)} -->`,
      "# Two Sum",
    ].join("\n");
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      if (init?.method === "PUT") {
        return jsonResponse({ content: { sha: `updated-${calls.length}` } });
      }
      if (url.includes("README.md")) {
        return jsonResponse({ sha: "old-readme-sha", content: toBase64(oldReadme), encoding: "base64", type: "file" });
      }
      return jsonResponse({ sha: "old-solution-sha", content: toBase64(oldSolution), encoding: "base64", type: "file" });
    };
    const service = new SyncService(new GitHubClient(fetchMock));

    await service.upload("token", repository, "main", submission);
    const writes = calls.filter((call) => call.init?.method === "PUT");
    const stage = JSON.parse(String(writes[0]?.init?.body)) as { sha?: string };
    const solution = JSON.parse(String(writes[1]?.init?.body)) as { sha?: string };
    const finalize = JSON.parse(String(writes[2]?.init?.body)) as { sha?: string };

    expect(stage.sha).toBe("old-readme-sha");
    expect(solution.sha).toBe("old-solution-sha");
    expect(finalize.sha).toBe(`updated-${calls.indexOf(writes[0]!) + 1}`);
  });

  it("refuses to overwrite a solution changed outside the extension", async () => {
    const fetchMock: typeof fetch = async (input) => {
      if (String(input).includes("README.md")) {
        return jsonResponse({
          sha: "readme",
          content: toBase64("<!-- Managed by GitPal -->\n<!-- solution-sha256: " + "0".repeat(64) + " -->"),
          encoding: "base64",
          type: "file",
        });
      }
      return jsonResponse({
        sha: "solution",
        content: toBase64("manually edited\n"),
        encoding: "base64",
        type: "file",
      });
    };
    const service = new SyncService(new GitHubClient(fetchMock));

    await expect(service.upload("token", repository, "main", submission))
      .rejects.toMatchObject({ code: "unmanaged_file" } satisfies Partial<GitHubServiceError>);
  });

  it("can resume the same solution after a partial Contents API failure", async () => {
    let readmeContent: string | null = null;
    let failSolutionWrite = true;
    let nextSha = 0;
    const fetchMock: typeof fetch = async (input, init) => {
      const url = String(input);
      if (init?.method !== "PUT") {
        if (url.includes("README.md") && readmeContent) {
          return jsonResponse({
            sha: "staged-readme-sha",
            content: toBase64(readmeContent),
            encoding: "base64",
            type: "file",
          });
        }
        return jsonResponse({ message: "Not Found" }, 404);
      }

      const body = JSON.parse(String(init.body)) as { content: string };
      if (url.includes("README.md")) readmeContent = atob(body.content);
      if (url.endsWith("solution.py") && failSolutionWrite) {
        failSolutionWrite = false;
        return jsonResponse({ message: "temporary service failure" }, 500);
      }
      nextSha += 1;
      return jsonResponse({ content: { sha: `sha-${nextSha}` } });
    };
    const service = new SyncService(new GitHubClient(fetchMock));

    await expect(service.upload("token", repository, "main", submission)).rejects.toThrow();
    await expect(service.upload("token", repository, "main", submission)).resolves.toMatchObject({
      solutionPath: "problems/two-sum/solution.py",
    });
  });

  it("rejects invalid problem slugs before making requests", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const service = new SyncService(new GitHubClient(fetchMock));

    await expect(service.upload("token", repository, "main", { ...submission, slug: "../other" }))
      .rejects.toMatchObject({ code: "invalid_input" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
