import type { ExtensionSettings, ProblemSubmission } from "./uiTypes";

export const MOCK_SUBMISSION: ProblemSubmission = {
  title: "Two Sum",
  slug: "two-sum",
  difficulty: "Easy",
  language: "Python3",
  repository: "your-name/leetcode-solutions",
  submittedAt: "Accepted just now",
};

export const DEFAULT_SETTINGS: ExtensionSettings = {
  repository: "your-name/leetcode-solutions",
  branch: "main",
  githubStatus: "disconnected",
  includePrivateRepositories: false,
};
