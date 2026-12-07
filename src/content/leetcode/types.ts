// Defines the metadata and submission types shared by LeetCode detection and synchronization.
export type SupportedLanguage = "Python" | "Python3";

export interface ProblemMetadata {
  title: string;
  slug: string;
  url: string;
}

export interface SubmissionSnapshot {
  problem: ProblemMetadata;
  language: SupportedLanguage;
  sourceCode: string;
  submittedAt: number;
  submissionId: string;
  runtime?: string;
  memory?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
}

export type SubmissionStatus =
  | "Accepted"
  | "Wrong Answer"
  | "Time Limit Exceeded"
  | "Runtime Error"
  | "Compile Error"
  | "Memory Limit Exceeded"
  | "Output Limit Exceeded"
  | "Unknown";
