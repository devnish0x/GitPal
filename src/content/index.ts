import { SubmissionObserver } from "./leetcode/submissionObserver";
import type { SubmissionSnapshot } from "./leetcode/types";

console.info("[LeetCode GitHub Sync] content script loaded:", location.pathname);

const observer = new SubmissionObserver({
  document,
  location,
  onAccepted: (submission: SubmissionSnapshot) => {
    console.info("[LeetCode GitHub Sync] Accepted Python submission:", {
      problem: submission.problem,
      language: submission.language,
      sourceCodeLength: submission.sourceCode.length,
      submissionId: submission.submissionId,
    });
    void chrome.runtime.sendMessage({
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
    }).then((response: { ok?: boolean; error?: { message?: string } }) => {
      if (response?.ok === false) {
        console.warn("[LeetCode GitHub Sync] Could not queue accepted submission:", response.error?.message);
      }
    }).catch(() => {
      console.warn("[LeetCode GitHub Sync] Could not communicate with the extension service worker.");
    });
  },
  onIgnored: (status) => {
    console.debug("[LeetCode GitHub Sync] Ignored submission result:", status);
  },
});

observer.start();
