export type Difficulty = "Easy" | "Medium" | "Hard";
export type GitHubConnectionStatus = "connected" | "disconnected";
export type UploadPhase = "idle" | "uploading" | "success" | "failure";

export interface ProblemSubmission {
  title: string;
  slug: string;
  difficulty: Difficulty | null;
  language: "Python" | "Python3";
  repository: string;
  submittedAt: string;
}

export interface ExtensionSettings {
  repository: string;
  branch: string;
  githubStatus: GitHubConnectionStatus;
  includePrivateRepositories: boolean;
}
