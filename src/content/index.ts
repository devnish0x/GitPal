import { SubmissionObserver } from "./leetcode/submissionObserver";
import type { SubmissionSnapshot } from "./leetcode/types";
import type { GitHubMessageResponse, GitHubRequest } from "@/shared/githubMessages";
import { showSubmissionConfirmationDialog, type SubmissionConfirmationDialogHandle } from "./submissionConfirmationDialog";

console.info("[GitPal] content script loaded:", location.pathname);

const observer = new SubmissionObserver({
  document,
  location,
  onAccepted: handleAcceptedSubmission,
  onIgnored: (status) => {
    console.debug("[GitPal] Ignored submission result:", status);
  },
});

observer.start();

function handleAcceptedSubmission(submission: SubmissionSnapshot): void {
  try {
    console.info("[GitPal] Accepted Python submission:", {
      problem: submission.problem,
      language: submission.language,
      sourceCodeLength: submission.sourceCode.length,
      submissionId: submission.submissionId,
    });

    let dialog: SubmissionConfirmationDialogHandle;
    dialog = showSubmissionConfirmationDialog(document, {
      onPush: () => {
        void pushSubmission(submission, dialog);
      },
      onCancel: () => dialog.close(),
    });
  } catch (error) {
    console.error("[GitPal] Could not handle accepted submission:", error);
  }
}

async function pushSubmission(
  submission: SubmissionSnapshot,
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
          reject(new Error(runtimeError.message));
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
      }
      reject(error);
    }
  });
}
