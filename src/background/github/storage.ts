import {
  GitHubServiceError,
  type GitHubAuth,
  type GitHubDeviceAuthorization,
  type GitHubRepository,
  type GitHubSubmission,
  MAX_SUBMISSION_COMMENTS_LENGTH,
} from "@/shared/githubTypes";

const AUTH_KEY = "githubAuth";
const REPOSITORIES_KEY = "githubRepositories";
const DEVICE_KEY = "githubDeviceAuthorization";
const SUBMISSION_KEY = "pendingSubmission";
const SETTINGS_KEY = "leetcodeGitHubSyncSettings";
const UPLOADED_IDS_KEY = "uploadedSubmissionIds";
const MAX_PENDING_SUBMISSIONS = 5;

export interface StoredDeviceAuthorization extends GitHubDeviceAuthorization {
  startedAt: number;
  interval: number;
}

export interface StoredExtensionSettings {
  repository: string;
  branch: string;
  includePrivateRepositories: boolean;
}

export interface ExtensionStorageArea {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export class GitHubStorage {
  private pendingQueueLock: Promise<void> = Promise.resolve();

  constructor(
    private readonly local: ExtensionStorageArea,
    private readonly session: ExtensionStorageArea,
  ) {}

  async getAuth(): Promise<GitHubAuth | null> {
    const result = await this.local.get(AUTH_KEY);
    const value: unknown = result[AUTH_KEY];
    if (!isAuth(value)) return null;
    return value;
  }

  async saveAuth(auth: GitHubAuth): Promise<void> {
    await this.local.set({ [AUTH_KEY]: auth });
    await this.session.remove(DEVICE_KEY);
  }

  async clearAuth(): Promise<void> {
    await this.local.remove([AUTH_KEY, REPOSITORIES_KEY]);
    await this.session.remove(DEVICE_KEY);
  }

  async saveDeviceAuthorization(value: StoredDeviceAuthorization): Promise<void> {
    await this.session.set({ [DEVICE_KEY]: value });
  }

  async getDeviceAuthorization(): Promise<StoredDeviceAuthorization | null> {
    const result = await this.session.get(DEVICE_KEY);
    const value: unknown = result[DEVICE_KEY];
    if (!isDeviceAuthorization(value)) {
      return null;
    }
    return value;
  }

  async clearDeviceAuthorization(): Promise<void> {
    await this.session.remove(DEVICE_KEY);
  }

  async saveRepositories(repositories: GitHubRepository[]): Promise<void> {
    await this.local.set({ [REPOSITORIES_KEY]: repositories });
  }

  async getRepositories(): Promise<GitHubRepository[]> {
    const result = await this.local.get(REPOSITORIES_KEY);
    const value: unknown = result[REPOSITORIES_KEY];
    if (!Array.isArray(value)) return [];
    return value.filter(isRepository);
  }

  async savePendingSubmission(submission: GitHubSubmission): Promise<void> {
    await this.withPendingQueueLock(async () => {
      const result = await this.local.get(SUBMISSION_KEY);
      const stored: unknown = result[SUBMISSION_KEY];
      const submissions = Array.isArray(stored)
        ? stored.filter(isSubmission)
        : isSubmission(stored)
          ? [stored]
          : [];
      if (submissions.some((item) => item.id === submission.id)) return;
      if (submissions.length >= MAX_PENDING_SUBMISSIONS) {
        throw new GitHubServiceError(
          "conflict",
          "There are several accepted submissions waiting. Upload or dismiss one before submitting more.",
        );
      }
      await this.local.set({ [SUBMISSION_KEY]: [...submissions, submission] });
    });
  }

  async getPendingSubmission(id?: string): Promise<GitHubSubmission | null> {
    const result = await this.local.get(SUBMISSION_KEY);
    const value: unknown = result[SUBMISSION_KEY];
    const submissions = Array.isArray(value)
      ? value.filter(isSubmission)
      : isSubmission(value)
        ? [value]
        : [];
    return id === undefined
      ? submissions[0] ?? null
      : submissions.find((submission) => submission.id === id) ?? null;
  }

  async removePendingSubmission(id: string): Promise<void> {
    await this.withPendingQueueLock(async () => {
      const result = await this.local.get(SUBMISSION_KEY);
      const value: unknown = result[SUBMISSION_KEY];
      const submissions = Array.isArray(value)
        ? value.filter(isSubmission)
        : isSubmission(value)
          ? [value]
          : [];
      const remaining = submissions.filter((submission) => submission.id !== id);
      if (remaining.length === 0) {
        await this.local.remove(SUBMISSION_KEY);
      } else {
        await this.local.set({ [SUBMISSION_KEY]: remaining });
      }
    });
  }

  async hasUploaded(id: string): Promise<boolean> {
    const result = await this.local.get(UPLOADED_IDS_KEY);
    return Array.isArray(result[UPLOADED_IDS_KEY]) && result[UPLOADED_IDS_KEY].includes(id);
  }

  async markUploaded(id: string): Promise<void> {
    const result = await this.local.get(UPLOADED_IDS_KEY);
    const values = Array.isArray(result[UPLOADED_IDS_KEY])
      ? result[UPLOADED_IDS_KEY].filter((value): value is string => typeof value === "string")
      : [];
    await this.local.set({ [UPLOADED_IDS_KEY]: [...new Set([...values, id])].slice(-100) });
  }

  async getSettings(): Promise<StoredExtensionSettings> {
    const result = await this.local.get(SETTINGS_KEY);
    const value: unknown = result[SETTINGS_KEY];
    if (!isRecord(value)) {
      return {
        repository: "",
        branch: "main",
        includePrivateRepositories: false,
      };
    }
    return {
      repository: typeof value.repository === "string" ? value.repository : "",
      branch: typeof value.branch === "string" ? value.branch : "main",
      includePrivateRepositories: value.includePrivateRepositories === true,
    };
  }

  private async withPendingQueueLock<T>(operation: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.pendingQueueLock;
    this.pendingQueueLock = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAuth(value: unknown): value is GitHubAuth {
  return isRecord(value)
    && typeof value.accessToken === "string"
    && typeof value.username === "string"
    && Array.isArray(value.scopes)
    && typeof value.connectedAt === "number";
}

function isDeviceAuthorization(value: unknown): value is StoredDeviceAuthorization {
  return isRecord(value)
    && typeof value.device_code === "string"
    && typeof value.user_code === "string"
    && typeof value.verification_uri === "string"
    && typeof value.expires_in === "number"
    && typeof value.interval === "number"
    && typeof value.startedAt === "number";
}

function isRepository(value: unknown): value is GitHubRepository {
  return isRecord(value)
    && Number.isSafeInteger(value.id)
    && typeof value.full_name === "string"
    && typeof value.private === "boolean"
    && typeof value.default_branch === "string";
}

function isSubmission(value: unknown): value is GitHubSubmission {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.title === "string"
    && typeof value.slug === "string"
    && typeof value.url === "string"
    && (value.language === "Python" || value.language === "Python3")
    && typeof value.sourceCode === "string"
    && typeof value.submittedAt === "number"
    && (
      value.comments === undefined
      || (typeof value.comments === "string" && value.comments.length <= MAX_SUBMISSION_COMMENTS_LENGTH)
    )
    && (
      value.runtime === undefined
      || (typeof value.runtime === "string" && value.runtime.length <= 100)
    )
    && (
      value.memory === undefined
      || (typeof value.memory === "string" && value.memory.length <= 100)
    )
    && (
      value.timeComplexity === undefined
      || (typeof value.timeComplexity === "string" && value.timeComplexity.length <= 100)
    )
    && (
      value.spaceComplexity === undefined
      || (typeof value.spaceComplexity === "string" && value.spaceComplexity.length <= 100)
    );
}

export function requireAuth(auth: GitHubAuth | null): GitHubAuth {
  if (!auth) throw new GitHubServiceError("not_connected", "Connect your GitHub account before syncing.");
  return auth;
}
