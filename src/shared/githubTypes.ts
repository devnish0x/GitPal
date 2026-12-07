import type { Difficulty } from "./uiTypes";

export const MAX_SUBMISSION_COMMENTS_LENGTH = 5000;

export interface GitHubUser {
  login: string;
}

export interface GitHubRepository {
  id: number;
  full_name: string;
  private: boolean;
  default_branch: string;
  permissions?: {
    push?: boolean;
  };
}

export interface GitHubAuth {
  accessToken: string;
  username: string;
  scopes: string[];
  connectedAt: number;
}

export interface GitHubDeviceAuthorization {
  device_code: string;
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

export interface GitHubSubmission {
  id: string;
  title: string;
  slug: string;
  url: string;
  language: "Python" | "Python3";
  sourceCode: string;
  difficulty: Difficulty | null;
  submittedAt: number;
  comments?: string;
  runtime?: string;
  memory?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
}

export type GitHubErrorCode =
  | "not_connected"
  | "auth_expired"
  | "auth_cancelled"
  | "invalid_input"
  | "not_found"
  | "permission_denied"
  | "conflict"
  | "rate_limited"
  | "network"
  | "api_error"
  | "unmanaged_file";

export class GitHubServiceError extends Error {
  constructor(
    public readonly code: GitHubErrorCode,
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GitHubServiceError";
  }
}
