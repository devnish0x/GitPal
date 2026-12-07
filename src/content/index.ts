import { SubmissionObserver } from "./leetcode/submissionObserver";
import type { SubmissionSnapshot } from "./leetcode/types";
import type { GitHubMessageResponse, GitHubRequest } from "@/shared/githubMessages";
import { showSubmissionConfirmationDialog, type SubmissionConfirmationDialogHandle } from "./submissionConfirmationDialog";

console.info("[GitPal] content script loaded:", location.pathname);

const observer = new SubmissionObserver({
  document,
  location,
  onAccepted: handleAcceptedSubmission,
  onAcceptedUpdate: handleAcceptedSubmissionUpdate,
  onIgnored: (status) => {
    console.debug("[GitPal] Ignored submission result:", status);
  },
});

observer.start();

const acceptedSubmissions = new Map<string, SubmissionSnapshot>();

function handleAcceptedSubmission(submission: SubmissionSnapshot): void {
  try {
    console.info("[GitPal] Accepted Python submission:", {
      problem: submission.problem,
      language: submission.language,
      sourceCodeLength: submission.sourceCode.length,
      submissionId: submission.submissionId,
    });

    const existing = acceptedSubmissions.get(submission.submissionId);
    if (existing) {
      Object.assign(existing, submission);
      return;
    }
    acceptedSubmissions.set(submission.submissionId, submission);

    let dialog: SubmissionConfirmationDialogHandle;
    dialog = showSubmissionConfirmationDialog(document, {
      onPush: (comments) => {
        void pushSubmission(submission, comments, dialog);
      },
      onCancel: () => {
        acceptedSubmissions.delete(submission.submissionId);
        dialog.close();
      },
    });
  } catch (error) {
    console.error("[GitPal] Could not handle accepted submission:", error);
  }
}

function handleAcceptedSubmissionUpdate(submission: SubmissionSnapshot): void {
  const existing = acceptedSubmissions.get(submission.submissionId);
  if (existing) Object.assign(existing, submission);
}

async function pushSubmission(
  submission: SubmissionSnapshot,
  comments: string,
  dialog: SubmissionConfirmationDialogHandle,
): Promise<void> {
  dialog.setBusy(true);
  dialog.setStatus("Uploading solution...");
  try {
    const queued = await sendMessage({
      type: "submission:accepted",
      submission: {
        id: submission.submissionId,
        title: submission.problem.title,
        slug: submission.problem.slug,
        url: submission.problem.url,
        language: submission.language,
        sourceCode: submission.sourceCode,
        difficulty: null,
        submittedAt: submission.submittedAt,
        ...(comments ? { comments } : {}),
        ...(submission.runtime ? { runtime: submission.runtime } : {}),
        ...(submission.memory ? { memory: submission.memory } : {}),
        ...(submission.timeComplexity ? { timeComplexity: submission.timeComplexity } : {}),
        ...(submission.spaceComplexity ? { spaceComplexity: submission.spaceComplexity } : {}),
      },
    });
    if (!queued.ok) throw new Error(queued.error.message);
    if (queued.data.status !== "queued") throw new Error("The submission could not be queued.");

    const uploaded = await sendMessage({
      type: "github:upload",
      submissionId: submission.submissionId,
    });
    if (!uploaded.ok) throw new Error(uploaded.error.message);
    if (uploaded.data.status !== "uploaded") throw new Error("GitHub did not confirm the upload.");

    acceptedSubmissions.delete(submission.submissionId);
    dialog.finish("Solution pushed to GitHub.");
  } catch (error) {
    console.error("[GitPal] Could not upload accepted submission:", error);
    dialog.setBusy(false);
    dialog.setStatus(error instanceof Error ? error.message : "The upload could not be completed.", true);
  }
}

function sendMessage(message: GitHubRequest): Promise<GitHubMessageResponse> {
  console.log("[GitPal] sending message", message.type);
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, (response: GitHubMessageResponse | undefined) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          console.error("[GitPal] chrome.runtime.lastError:", runtimeError.message);
          reject(toUserFacingRuntimeError(runtimeError.message));
          return;
        }
        if (!response) {
          reject(new Error("The extension service worker returned no response."));
          return;
        }
        resolve(response);
      });
    } catch (error) {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        console.error("[GitPal] chrome.runtime.lastError:", runtimeError.message);
        reject(toUserFacingRuntimeError(runtimeError.message));
        return;
      }
      reject(toUserFacingRuntimeError(error));
    }
  });
}

function toUserFacingRuntimeError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/extension context invalidated/i.test(message)) {
    return new Error("GitPal was reloaded. Refresh this LeetCode tab, then try again.");
  }
  return error instanceof Error ? error : new Error(message);
}
