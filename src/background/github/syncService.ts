import {
  GitHubServiceError,
  MAX_SUBMISSION_COMMENTS_LENGTH,
  type GitHubRepository,
  type GitHubSubmission,
} from "@/shared/githubTypes";
import { isValidBranchName } from "@/shared/githubValidation";
import { GitHubClient } from "./client";

const MANAGED_MARKER = "<!-- Managed by GitPal -->";
const LEGACY_MANAGED_MARKER = "<!-- Managed by LeetCode GitHub Sync -->";
const SOLUTION_HASH_PREFIX = "<!-- solution-sha256: ";
const IN_PROGRESS_PREFIX = "<!-- sync-in-progress-sha256: ";
const BASE_HASH_PREFIX = "<!-- sync-base-sha256: ";

function isManagedReadme(content: string): boolean {
  return content.startsWith(MANAGED_MARKER) || content.startsWith(LEGACY_MANAGED_MARKER);
}

interface ContentsFile {
  sha: string;
  content: string;
  encoding: string;
  type: string;
}

interface UploadResult {
  commitUrl: string;
  solutionPath: string;
  readmePath: string;
}

interface PutFileResponse {
  commit?: { html_url?: string };
  content: { sha: string };
}

export function validateSubmission(submission: GitHubSubmission): void {
  if (
    !submission
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(submission.slug)
    || submission.title.trim().length === 0
    || submission.title.length > 300
    || !/^https:\/\/leetcode\.com\/problems\/[a-z0-9-]+\/?$/.test(submission.url)
    || submission.url.replace(/\/$/, "").split("/").at(-1) !== submission.slug
    || !["Python", "Python3"].includes(submission.language)
    || submission.sourceCode.trim().length === 0
    || submission.sourceCode.length > 500_000
    || !Number.isFinite(submission.submittedAt)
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
    throw new GitHubServiceError("invalid_input", "Submission details are invalid or incomplete.");
  }
  if (submission.difficulty && !["Easy", "Medium", "Hard"].includes(submission.difficulty)) {
    throw new GitHubServiceError("invalid_input", "Submission difficulty is invalid.");
  }
}

function encodeContent(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeContent(value: ContentsFile): string {
  if (value.encoding !== "base64" || typeof value.content !== "string") return "";
  const binary = atob(value.content.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export class SyncService {
  constructor(private readonly client: GitHubClient) {}

  async upload(
    token: string,
    repository: GitHubRepository,
    branch: string,
    submission: GitHubSubmission,
    uploadedAt = new Date(),
  ): Promise<UploadResult> {
    validateSubmission(submission);
    if (!isValidBranchName(branch)) {
      throw new GitHubServiceError("invalid_input", "Repository branch name is invalid.");
    }

    const basePath = `problems/${submission.slug}`;
    const solutionPath = `${basePath}/solution.py`;
    const readmePath = `${basePath}/README.md`;
    const apiRepository = repository.full_name.split("/");
    if (apiRepository.length !== 2 || apiRepository.some((part) => !/^[\w.-]+$/.test(part))) {
      throw new GitHubServiceError("invalid_input", "Configured GitHub repository is invalid.");
    }
    const repoPath = `/repos/${apiRepository[0]}/${apiRepository[1]}/contents`;
    const existingReadme = await this.getExistingFile(token, `${repoPath}/${readmePath}`, branch);
    const existingSolution = await this.getExistingFile(token, `${repoPath}/${solutionPath}`, branch);

    const existingReadmeContent = existingReadme ? decodeContent(existingReadme) : "";
    if (existingSolution && !isManagedReadme(existingReadmeContent)) {
      throw new GitHubServiceError(
        "unmanaged_file",
        "A solution.py already exists at this path and is not marked as managed by this extension. It was not overwritten.",
      );
    }
    if (existingReadme && !isManagedReadme(existingReadmeContent)) {
      throw new GitHubServiceError(
        "unmanaged_file",
        "A README.md already exists at this path and is not marked as managed by this extension. It was not overwritten.",
      );
    }
    const solutionContent = submission.sourceCode.endsWith("\n") ? submission.sourceCode : `${submission.sourceCode}\n`;
    const nextHash = await sha256(solutionContent);
    const inProgressHash = /^<!-- sync-in-progress-sha256: ([a-f0-9]{64}) -->$/m
      .exec(existingReadmeContent)?.[1];
    const inProgressBaseHash = /^<!-- sync-base-sha256: ([a-f0-9]{64}|none) -->$/m
      .exec(existingReadmeContent)?.[1];
    if (inProgressHash && inProgressHash !== nextHash) {
      throw new GitHubServiceError(
        "unmanaged_file",
        "A previous sync is incomplete for different solution content. Review the files in GitHub before syncing again.",
      );
    }
    const existingSolutionHash = existingSolution ? await sha256(decodeContent(existingSolution)) : null;
    if (inProgressHash === nextHash) {
      if (
        !inProgressBaseHash
        || (existingSolutionHash === null && inProgressBaseHash !== "none")
        || (
          existingSolutionHash !== null
          && existingSolutionHash !== nextHash
          && existingSolutionHash !== inProgressBaseHash
        )
      ) {
        throw new GitHubServiceError(
          "unmanaged_file",
          "Files changed during an incomplete sync. Review the solution and README in GitHub before syncing again.",
        );
      }
    } else if (existingSolution) {
      const expectedHash = /^<!-- solution-sha256: ([a-f0-9]{64}) -->$/m.exec(existingReadmeContent)?.[1];
      if (!expectedHash || expectedHash !== existingSolutionHash) {
        throw new GitHubServiceError(
          "unmanaged_file",
          "The existing solution has changed since the extension last synced it. It was not overwritten.",
        );
      }
    }

    console.log("upload submission", submission);

    const baseHash = inProgressHash === nextHash
      ? inProgressBaseHash!
      : existingSolutionHash ?? "none";
    const stagedReadme = this.createReadme(submission, uploadedAt, nextHash, baseHash, true);
    const stagedReadmeResult = await this.putFile(
      token,
      `${repoPath}/${readmePath}`,
      stagedReadme,
      `Prepare ${submission.slug} solution sync`,
      branch,
      existingReadme?.sha,
    );
    const solutionResult = existingSolutionHash === nextHash
      ? null
      : await this.putFile(
          token,
          `${repoPath}/${solutionPath}`,
          solutionContent,
          `Sync ${submission.slug} solution`,
          branch,
          existingSolution?.sha,
        );
    const readme = this.createReadme(submission, uploadedAt, nextHash, baseHash, false);
    const readmeResult = await this.putFile(
      token,
      `${repoPath}/${readmePath}`,
      readme,
      `Sync ${submission.slug} metadata`,
      branch,
      stagedReadmeResult.content?.sha,
    );

    return {
      commitUrl: readmeResult.commit?.html_url ?? solutionResult?.commit?.html_url ?? "",
      solutionPath,
      readmePath,
    };
  }

  private async getExistingFile(
    token: string,
    path: string,
    branch: string,
  ): Promise<ContentsFile | null> {
    try {
      const value: unknown = await this.client.request(`${path}?ref=${encodeURIComponent(branch)}`, token);
      if (
        typeof value === "object"
        && value !== null
        && "sha" in value
        && typeof value.sha === "string"
        && "content" in value
        && typeof value.content === "string"
        && "encoding" in value
        && typeof value.encoding === "string"
        && "type" in value
        && value.type === "file"
      ) {
        return value as ContentsFile;
      }
      throw new GitHubServiceError("api_error", "GitHub returned invalid repository file data.");
    } catch (error) {
      if (error instanceof GitHubServiceError && error.code === "not_found") return null;
      throw error;
    }
  }

  private async putFile(
    token: string,
    path: string,
    content: string,
    message: string,
    branch: string,
    sha?: string,
  ): Promise<PutFileResponse> {
    const body: Record<string, unknown> = {
      message,
      content: encodeContent(content),
      branch,
    };
    if (sha) body.sha = sha;
    const value: unknown = await this.client.request(path, token, {
      method: "PUT",
      body: JSON.stringify(body),
    });
    if (
      typeof value !== "object"
      || value === null
      || !("content" in value)
      || typeof value.content !== "object"
      || value.content === null
      || !("sha" in value.content)
      || typeof value.content.sha !== "string"
    ) {
      throw new GitHubServiceError("api_error", "GitHub did not confirm the repository file update.");
    }
    return value as PutFileResponse;
  }

  private createReadme(
    submission: GitHubSubmission,
    date: Date,
    solutionHash: string,
    baseHash: string,
    inProgress: boolean,
  ): string {
    const difficulty = submission.difficulty ? `\n- **Difficulty:** ${submission.difficulty}` : "";
    const comments = submission.comments
      ?.trim()
      .replace(/\r\n?/g, "\n")
      .replace(/\n/g, "  \n");
    const timeComplexity = submission.timeComplexity?.trim().replace(/[ \t]*[\r\n]+[ \t]*/g, " ");
    const spaceComplexity = submission.spaceComplexity?.trim().replace(/[ \t]*[\r\n]+[ \t]*/g, " ");
    return [
      MANAGED_MARKER,
      ...(inProgress
        ? [`${IN_PROGRESS_PREFIX}${solutionHash} -->`, `${BASE_HASH_PREFIX}${baseHash} -->`]
        : [`${SOLUTION_HASH_PREFIX}${solutionHash} -->`]),
      `# ${submission.title.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}[\]()#+.!|>~-]/g, "\\$&")}`,
      "",
      `- **LeetCode:** [${submission.slug}](${submission.url})`,
      `- **Language:** ${submission.language}${difficulty}`,
      `- **Uploaded:** ${date.toISOString().slice(0, 10)}`,
      "",
      ...(submission.runtime || submission.memory
        ? [
            "## LeetCode Submission Performance",
            "",
            ...(submission.runtime ? [`- **Runtime:** ${submission.runtime}`] : []),
            ...(submission.memory ? [`- **Memory:** ${submission.memory}`] : []),
            "",
          ]
        : []),
      ...(timeComplexity || spaceComplexity
        ? [
            "## Complexity",
            "",
            ...(timeComplexity ? [`- **Time:** ${timeComplexity}`] : []),
            ...(spaceComplexity ? [`- **Space:** ${spaceComplexity}`] : []),
            "",
          ]
        : []),
      ...(comments ? ["## Notes", "", comments, ""] : []),
      "Solution: [solution.py](./solution.py)",
      "",
    ].join("\n");
  }
}
