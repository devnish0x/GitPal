import {
  GitHubServiceError,
  MAX_SUBMISSION_COMMENTS_LENGTH,
  type GitHubRepository,
  type GitHubSubmission,
} from "@/shared/githubTypes";
import type { GitHubMessageResponse, GitHubRequest } from "@/shared/githubMessages";
import { isValidBranchName } from "@/shared/githubValidation";
import { GitHubAuthService } from "./authService";
import { GitHubClient } from "./client";
import { RepositoryService } from "./repositoryService";
import { GitHubStorage, requireAuth } from "./storage";
import { SyncService } from "./syncService";

const client = new GitHubClient();
const storage = new GitHubStorage(chrome.storage.local, chrome.storage.session);
const authService = new GitHubAuthService(client, storage, import.meta.env.VITE_GITHUB_CLIENT_ID ?? "");
const repositoryService = new RepositoryService(client);
const syncService = new SyncService(client);
const uploadsInProgress = new Map<string, Promise<GitHubMessageResponse>>();

export function registerGitHubMessageHandler(): void {
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (!isGitHubRequest(message)) return;
    console.log("[GitPal] message received", message.type);
    if (
      message.type === "submission:accepted"
      && !sender.url?.startsWith("https://leetcode.com/problems/")
    ) {
      sendResponse(failure(new GitHubServiceError("invalid_input", "Submission source is not an allowed LeetCode page.")));
      return;
    }

    void handleMessage(message).then(sendResponse).catch(async (error: unknown) => {
      const serviceError = asServiceError(error);
      if (serviceError.code === "auth_expired") {
        await storage.clearAuth().catch(() => {
          console.error("[GitPal] Could not clear expired GitHub credentials.");
        });
      }
      sendResponse(failure(serviceError));
    });
    return true;
  });
}

async function handleMessage(request: GitHubRequest): Promise<GitHubMessageResponse> {
  switch (request.type) {
    case "github:auth:start": {
      const authorization = await authService.start(request.includePrivateRepositories);
      const publicAuthorization = {
        user_code: authorization.user_code,
        verification_uri: authorization.verification_uri,
        expires_in: authorization.expires_in,
        interval: authorization.interval,
      };
      return success({ status: "started", authorization: publicAuthorization });
    }
    case "github:auth:poll": {
      const status = await authService.poll();
      return success(status);
    }
    case "github:auth:cancel":
      await authService.cancel();
      return success({ status: "cancelled" });
    case "github:disconnect":
      await authService.disconnect();
      await chrome.storage.local.set({
        leetcodeGitHubSyncSettings: {
          ...(await storage.getSettings()),
          repository: "",
          githubStatus: "disconnected",
        },
      });
      return success({ status: "disconnected" });
    case "github:state":
      return getState();
    case "github:repositories:refresh":
      return refreshRepositories();
    case "github:repository:select":
      return selectRepository(request.repository, request.branch);
    case "github:settings:save":
      return saveSettings(request.includePrivateRepositories);
    case "submission:accepted":
      validateIncomingSubmission(request.submission);
      if (await storage.hasUploaded(request.submission.id)) {
        return success({ status: "queued" });
      }
      await storage.savePendingSubmission(request.submission);
      return success({ status: "queued" });
    case "submission:cancel": {
      const current = await storage.getPendingSubmission();
      if (current?.id === request.submissionId) await storage.removePendingSubmission(request.submissionId);
      return success({ status: "discarded" });
    }
    case "github:upload":
      return upload(request.submissionId);
  }
}

async function getState(): Promise<GitHubMessageResponse> {
  const [auth, repositories, settings, pending] = await Promise.all([
    storage.getAuth(),
    storage.getRepositories(),
    storage.getSettings(),
    storage.getPendingSubmission(),
  ]);
  const pendingSubmission = pending
    ? (({ sourceCode: _sourceCode, ...metadata }) => metadata)(pending)
    : null;
  return success({
    status: "state",
    username: auth?.username ?? null,
    repositories,
    settings: { ...settings, githubStatus: auth ? "connected" : "disconnected" },
    pendingSubmission,
  });
}

async function refreshRepositories(): Promise<GitHubMessageResponse> {
  const auth = requireAuth(await storage.getAuth());
  const repositories = await repositoryService.listWritableRepositories(auth.accessToken);
  await storage.saveRepositories(repositories);
  return success({ status: "repositories", repositories });
}

async function selectRepository(repositoryName: string, branch: string): Promise<GitHubMessageResponse> {
  requireAuth(await storage.getAuth());
  if ((repositoryName && !/^[\w.-]+\/[\w.-]+$/.test(repositoryName)) || !isValidBranchName(branch)) {
    throw new GitHubServiceError("invalid_input", "Repository or branch selection is invalid.");
  }
  let selected: GitHubRepository | null = null;
  if (repositoryName) {
    const repositories = await storage.getRepositories();
    selected = repositoryService.validateSelection(repositoryName, repositories);
  }
  const settings = await storage.getSettings();
  const next = {
    ...settings,
    repository: selected?.full_name ?? "",
    branch,
    githubStatus: "connected" as const,
  };
  await chrome.storage.local.set({ leetcodeGitHubSyncSettings: next });
  return success({ status: "selected", settings: next });
}

async function saveSettings(
  includePrivateRepositories: boolean,
): Promise<GitHubMessageResponse> {
  const current = await storage.getSettings();
  const auth = await storage.getAuth();
  const next = {
    ...current,
    includePrivateRepositories,
    githubStatus: auth ? "connected" as const : "disconnected" as const,
  };
  await chrome.storage.local.set({ leetcodeGitHubSyncSettings: next });
  return success({ status: "saved", settings: next });
}

async function upload(submissionId: string): Promise<GitHubMessageResponse> {
  if (!submissionId || submissionId.length > 200) {
    throw new GitHubServiceError("invalid_input", "Submission reference is invalid.");
  }
  const existing = uploadsInProgress.get(submissionId);
  if (existing) return existing;

  const operation = performUpload(submissionId);
  uploadsInProgress.set(submissionId, operation);
  try {
    return await operation;
  } finally {
    uploadsInProgress.delete(submissionId);
  }
}

async function performUpload(submissionId: string): Promise<GitHubMessageResponse> {
  if (await storage.hasUploaded(submissionId)) {
    throw new GitHubServiceError("conflict", "This submission has already been uploaded.");
  }
  const [authValue, submission, settings, repositories] = await Promise.all([
    storage.getAuth(),
    storage.getPendingSubmission(submissionId),
    storage.getSettings(),
    storage.getRepositories(),
  ]);
  const auth = requireAuth(authValue);
  if (!submission || submission.id !== submissionId) {
    throw new GitHubServiceError("not_found", "The accepted submission is no longer available. Submit it again.");
  }
  const repository = repositoryService.validateSelection(settings.repository, repositories);
  const result = await syncService.upload(
    auth.accessToken,
    repository,
    settings.branch || repository.default_branch,
    submission,
  );
  await storage.markUploaded(submission.id);
  await storage.removePendingSubmission(submission.id);
  return success({ status: "uploaded", ...result });
}

function validateIncomingSubmission(submission: GitHubSubmission): void {
  if (
    !submission
    || typeof submission.id !== "string"
    || submission.id.length === 0
    || submission.id.length > 200
    || typeof submission.title !== "string"
    || submission.title.trim().length === 0
    || submission.title.length > 300
    || typeof submission.slug !== "string"
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(submission.slug)
    || typeof submission.url !== "string"
    || !/^https:\/\/leetcode\.com\/problems\/[a-z0-9-]+\/?$/.test(submission.url)
    || submission.url.replace(/\/$/, "").split("/").at(-1) !== submission.slug
    || typeof submission.sourceCode !== "string"
    || submission.sourceCode.trim().length === 0
    || submission.sourceCode.length > 500_000
    || !Number.isFinite(submission.submittedAt)
    || (submission.language !== "Python" && submission.language !== "Python3")
    || (submission.difficulty != null && !["Easy", "Medium", "Hard"].includes(submission.difficulty))
    || (
      submission.comments !== undefined
      && (typeof submission.comments !== "string" || submission.comments.length > MAX_SUBMISSION_COMMENTS_LENGTH)
    )
    || (
      submission.runtime !== undefined
      && (typeof submission.runtime !== "string" || submission.runtime.length > 100)
    )
    || (
      submission.memory !== undefined
      && (typeof submission.memory !== "string" || submission.memory.length > 100)
    )
    || (
      submission.timeComplexity !== undefined
      && (typeof submission.timeComplexity !== "string" || submission.timeComplexity.length > 100)
    )
    || (
      submission.spaceComplexity !== undefined
      && (typeof submission.spaceComplexity !== "string" || submission.spaceComplexity.length > 100)
    )
  ) {
    throw new GitHubServiceError("invalid_input", "Accepted submission data is invalid.");
  }
}

function isGitHubRequest(value: unknown): value is GitHubRequest {
  if (typeof value !== "object" || value === null || !("type" in value) || typeof value.type !== "string") {
    return false;
  }
  return [
    "github:auth:start",
    "github:auth:poll",
    "github:auth:cancel",
    "github:disconnect",
    "github:state",
    "github:repositories:refresh",
    "github:repository:select",
    "github:settings:save",
    "submission:accepted",
    "submission:cancel",
    "github:upload",
  ].includes(value.type);
}

function success(
  data: Extract<GitHubMessageResponse, { ok: true }>["data"],
): GitHubMessageResponse {
  return { ok: true, data };
}

function failure(error: GitHubServiceError): GitHubMessageResponse {
  return {
    ok: false,
    error: {
      code: error.code,
      message: error.message,
      ...(error.retryAfterSeconds !== undefined ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
    },
  };
}

function asServiceError(error: unknown): GitHubServiceError {
  if (error instanceof GitHubServiceError) return error;
  return new GitHubServiceError("api_error", "An unexpected GitHub operation failed.");
}
