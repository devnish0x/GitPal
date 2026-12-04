import {
  GitHubServiceError,
  type GitHubDeviceAuthorization,
  type GitHubRepository,
  type GitHubUser,
} from "@/shared/githubTypes";

const API_BASE = "https://api.github.com";
const DEVICE_CODE_URL = "https://github.com/login/device/code";
const ACCESS_TOKEN_URL = "https://github.com/login/oauth/access_token";
const API_VERSION = "2022-11-28";

type JsonRecord = Record<string, unknown>;

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json() as unknown;
  } catch {
    throw new GitHubServiceError("api_error", "GitHub returned an unreadable response.");
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function apiError(response: Response, body: unknown): GitHubServiceError {
  if (response.status === 401) {
    return new GitHubServiceError("auth_expired", "GitHub authorization expired or was revoked. Reconnect your account.");
  }
  if (
    response.status === 403
    && (
      response.headers.get("X-RateLimit-Remaining") === "0"
      || response.headers.has("Retry-After")
      || (isRecord(body) && typeof body.message === "string" && /rate limit/i.test(body.message))
    )
  ) {
    const reset = Number(response.headers.get("X-RateLimit-Reset"));
    const retryAfterSeconds = Number.isFinite(reset) ? Math.max(0, reset - Math.floor(Date.now() / 1000)) : undefined;
    return new GitHubServiceError("rate_limited", "GitHub API rate limit reached. Try again later.", retryAfterSeconds);
  }
  if (response.status === 403) {
    return new GitHubServiceError("permission_denied", "GitHub denied access. Check repository permissions.");
  }
  if (response.status === 404) {
    return new GitHubServiceError("not_found", "The requested GitHub resource was not found.");
  }
  if (response.status === 409 || response.status === 422) {
    return new GitHubServiceError("conflict", "GitHub rejected the change because the repository changed or the request conflicts.");
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("Retry-After"));
    return new GitHubServiceError(
      "rate_limited",
      "GitHub API rate limit reached. Try again later.",
      Number.isFinite(retryAfter) ? retryAfter : undefined,
    );
  }

  const message = isRecord(body) && typeof body.message === "string" ? body.message : "";
  if (/permission|access denied/i.test(message)) {
    return new GitHubServiceError("permission_denied", "GitHub denied access. Check repository permissions.");
  }
  return new GitHubServiceError("api_error", `GitHub request failed (${response.status}).`);
}

export class GitHubClient {
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = globalThis.fetch) {
    this.fetchImpl = fetchImpl.bind(globalThis);
  }

  async request<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${API_BASE}${path}`, {
        ...init,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": API_VERSION,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
      });
    } catch {
      throw new GitHubServiceError("network", "Could not reach GitHub. Check your connection and try again.");
    }

    const body = await readJson(response);
    if (!response.ok) throw apiError(response, body);
    return body as T;
  }

  async requestOAuth(url: string, body: URLSearchParams): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
    } catch (error) {
      console.error("[GitPal] GitHub authorization request failed:", error);
      throw new GitHubServiceError("network", "Could not reach GitHub authorization. Check your connection.");
    }
    const payload = await readJson(response);
    if (!response.ok) throw apiError(response, payload);
    return payload;
  }

  async getUser(token: string): Promise<GitHubUser> {
    const value: unknown = await this.request("/user", token);
    if (!isRecord(value) || typeof value.login !== "string") {
      throw new GitHubServiceError("api_error", "GitHub returned an invalid user profile.");
    }
    return { login: value.login };
  }

  async listRepositories(token: string): Promise<GitHubRepository[]> {
    const repos: GitHubRepository[] = [];
    for (let page = 1; page <= 10; page += 1) {
      const value: unknown = await this.request(
        `/user/repos?per_page=100&sort=updated&page=${page}&type=all`,
        token,
      );
      if (!Array.isArray(value)) {
        throw new GitHubServiceError("api_error", "GitHub returned an invalid repository list.");
      }
      for (const item of value) {
        if (
          isRecord(item)
          && Number.isSafeInteger(item.id)
          && typeof item.full_name === "string"
          && typeof item.private === "boolean"
          && typeof item.default_branch === "string"
        ) {
          repos.push({
            id: item.id as number,
            full_name: item.full_name,
            private: item.private,
            default_branch: item.default_branch,
            ...(isRecord(item.permissions) ? { permissions: { push: item.permissions.push === true } } : {}),
          });
        }
      }
      if (value.length < 100) return repos;
    }
    return repos;
  }

  async startDeviceAuthorization(
    clientId: string,
    scopes: string[],
  ): Promise<GitHubDeviceAuthorization> {
    const value = await this.requestOAuth(DEVICE_CODE_URL, new URLSearchParams({
      client_id: clientId,
      scope: scopes.join(" "),
    }));
    if (
      !isRecord(value)
      || typeof value.device_code !== "string"
      || typeof value.user_code !== "string"
      || typeof value.verification_uri !== "string"
      || !value.verification_uri.startsWith("https://github.com/")
      || typeof value.expires_in !== "number"
      || typeof value.interval !== "number"
    ) {
      throw new GitHubServiceError("api_error", "GitHub returned invalid device authorization details.");
    }
    return {
      device_code: value.device_code,
      user_code: value.user_code,
      verification_uri: value.verification_uri,
      expires_in: value.expires_in,
      interval: value.interval,
    };
  }

  async pollDeviceAuthorization(clientId: string, deviceCode: string): Promise<
    { status: "pending" | "slow_down" | "complete"; accessToken?: string; scope?: string }
  > {
    const value = await this.requestOAuth(ACCESS_TOKEN_URL, new URLSearchParams({
      client_id: clientId,
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    }));
    if (!isRecord(value)) {
      throw new GitHubServiceError("api_error", "GitHub returned invalid authorization status.");
    }
    switch (value.error) {
      case "authorization_pending":
        return { status: "pending" };
      case "slow_down":
        return { status: "slow_down" };
      case "expired_token":
        throw new GitHubServiceError("auth_cancelled", "The GitHub authorization code expired. Start again.");
      case "access_denied":
        throw new GitHubServiceError("auth_cancelled", "GitHub authorization was cancelled.");
      default:
        if (typeof value.access_token === "string" && value.access_token.length > 0) {
          return {
            status: "complete",
            accessToken: value.access_token,
            scope: typeof value.scope === "string" ? value.scope : "",
          };
        }
        throw new GitHubServiceError("api_error", "GitHub returned an unexpected authorization response.");
    }
  }
}
