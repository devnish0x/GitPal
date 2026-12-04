import type {
  GitHubDeviceAuthorization,
  GitHubErrorCode,
  GitHubRepository,
  GitHubSubmission,
} from "./githubTypes";
import type { ExtensionSettings } from "./uiTypes";

export type GitHubRequest =
  | { type: "github:auth:start"; includePrivateRepositories: boolean }
  | { type: "github:auth:poll" }
  | { type: "github:auth:cancel" }
  | { type: "github:disconnect" }
  | { type: "github:state" }
  | { type: "github:repositories:refresh" }
  | { type: "github:repository:select"; repository: string; branch: string }
  | { type: "github:settings:save"; includePrivateRepositories: boolean }
  | { type: "submission:accepted"; submission: GitHubSubmission }
  | { type: "submission:cancel"; submissionId: string }
  | { type: "github:upload"; submissionId: string };

export type PublicDeviceAuthorization = Omit<GitHubDeviceAuthorization, "device_code">;

export type GitHubResponseData =
  | { status: "started"; authorization: PublicDeviceAuthorization }
  | { status: "pending" | "slow_down" }
  | { status: "connected"; username: string; repositories: GitHubRepository[] }
  | { status: "cancelled" }
  | { status: "disconnected" }
  | {
      status: "state";
      username: string | null;
      repositories: GitHubRepository[];
      settings: ExtensionSettings;
      pendingSubmission: Omit<GitHubSubmission, "sourceCode"> | null;
    }
  | { status: "repositories"; repositories: GitHubRepository[] }
  | { status: "selected"; settings: ExtensionSettings }
  | { status: "saved"; settings: ExtensionSettings }
  | { status: "discarded" }
  | { status: "queued" }
  | { status: "uploaded"; commitUrl: string; solutionPath: string; readmePath: string };

export type GitHubMessageResponse =
  | { ok: true; data: GitHubResponseData }
  | { ok: false; error: { code: GitHubErrorCode; message: string; retryAfterSeconds?: number } };

export async function sendGitHubMessage(
  message: GitHubRequest,
): Promise<GitHubMessageResponse> {
  return chrome.runtime.sendMessage(message) as Promise<GitHubMessageResponse>;
}
