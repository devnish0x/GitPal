import {
  GitHubServiceError,
  type GitHubRepository,
} from "@/shared/githubTypes";
import { GitHubClient } from "./client";

export class RepositoryService {
  constructor(private readonly client: GitHubClient) {}

  async listWritableRepositories(token: string): Promise<GitHubRepository[]> {
    return (await this.client.listRepositories(token))
      .filter((repository) => repository.permissions?.push === true);
  }

  validateSelection(
    selectedFullName: string,
    repositories: GitHubRepository[],
  ): GitHubRepository {
    const repository = repositories.find((item) => item.full_name === selectedFullName);
    if (!repository || repository.permissions?.push !== true) {
      throw new GitHubServiceError("permission_denied", "Choose a repository where your account can push changes.");
    }
    return repository;
  }
}
