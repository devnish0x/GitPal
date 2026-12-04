import {
  GitHubServiceError,
  type GitHubAuth,
  type GitHubDeviceAuthorization,
} from "@/shared/githubTypes";
import { GitHubClient } from "./client";
import { GitHubStorage } from "./storage";
import { RepositoryService } from "./repositoryService";

export class GitHubAuthService {
  constructor(
    private readonly client: GitHubClient,
    private readonly storage: GitHubStorage,
    private readonly clientId: string,
  ) {}

  async start(includePrivateRepositories: boolean): Promise<GitHubDeviceAuthorization> {
    if (!this.clientId) {
      throw new GitHubServiceError(
        "invalid_input",
        "GitHub OAuth is not configured. Set VITE_GITHUB_CLIENT_ID and rebuild the extension.",
      );
    }
    const scopes = includePrivateRepositories ? ["repo"] : ["public_repo"];
    const authorization = await this.client.startDeviceAuthorization(this.clientId, scopes);
    await this.storage.saveDeviceAuthorization({
      ...authorization,
      startedAt: Date.now(),
    });
    return authorization;
  }

  async poll(): Promise<
    | { status: "pending" | "slow_down" }
    | { status: "connected"; username: string; repositories: Awaited<ReturnType<RepositoryService["listWritableRepositories"]>> }
  > {
    const device = await this.storage.getDeviceAuthorization();
    if (!device) throw new GitHubServiceError("auth_cancelled", "No GitHub authorization is pending.");
    if (Date.now() > device.startedAt + device.expires_in * 1000) {
      await this.storage.clearDeviceAuthorization();
      throw new GitHubServiceError("auth_cancelled", "The GitHub authorization code expired. Start again.");
    }

    const result = await this.client.pollDeviceAuthorization(this.clientId, device.device_code);
    if (result.status === "pending" || result.status === "slow_down") return { status: result.status };
    if (!result.accessToken) {
      throw new GitHubServiceError("api_error", "GitHub authorization completed without an access token.");
    }

    const user = await this.client.getUser(result.accessToken);
    const auth: GitHubAuth = {
      accessToken: result.accessToken,
      username: user.login,
      scopes: (result.scope ?? "").split(/[,\s]+/).filter(Boolean),
      connectedAt: Date.now(),
    };
    await this.storage.saveAuth(auth);
    const repositoryService = new RepositoryService(this.client);
    const repositories = await repositoryService.listWritableRepositories(result.accessToken);
    await this.storage.saveRepositories(repositories);
    return { status: "connected", username: user.login, repositories };
  }

  async cancel(): Promise<void> {
    await this.storage.clearDeviceAuthorization();
  }

  async disconnect(): Promise<void> {
    await this.storage.clearAuth();
  }
}
