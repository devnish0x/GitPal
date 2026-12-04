import { useCallback, useEffect, useState } from "react";
import { EXTENSION_NAME } from "@/shared/constants";
import { DEFAULT_SETTINGS } from "@/shared/mockData";
import type { GitHubSubmission } from "@/shared/githubTypes";
import { sendGitHubMessage } from "@/shared/githubMessages";
import type { ExtensionSettings, UploadPhase } from "@/shared/uiTypes";
import { GitHubStatus } from "./components/GitHubStatus";
import { SubmissionConfirmationCard } from "./components/SubmissionConfirmationCard";

export function App() {
  const [showSubmission, setShowSubmission] = useState(true);
  const [phase, setPhase] = useState<UploadPhase>("idle");
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [username, setUsername] = useState<string | null>(null);
  const [pending, setPending] = useState<Omit<GitHubSubmission, "sourceCode"> | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);

  const refreshState = useCallback(async () => {
    const response = await sendGitHubMessage({ type: "github:state" });
    if (!response.ok) {
      setError(response.error.message);
      return;
    }
    if (response.data.status !== "state") return;
    setSettings(response.data.settings);
    setUsername(response.data.username);
    setPending(response.data.pendingSubmission);
  }, []);

  useEffect(() => {
    void refreshState()
      .catch(() => setError("Could not load extension state."))
      .finally(() => setLoading(false));
  }, [refreshState]);

  const openSettings = () => {
    chrome.runtime.openOptionsPage();
  };

  const upload = async () => {
    if (!pending || !settings.repository || !username) return;
    setPhase("uploading");
    setError(undefined);
    try {
      const response = await sendGitHubMessage({ type: "github:upload", submissionId: pending.id });
      if (!response.ok) throw new Error(response.error.message);
      if (response.data.status !== "uploaded") throw new Error("GitHub did not confirm the upload.");
      setPhase("success");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The upload could not be completed.");
      setPhase("failure");
    }
  };

  const dismissResult = () => {
    setPhase("idle");
    void refreshState();
  };

  const cancel = async () => {
    if (pending) {
      const response = await sendGitHubMessage({ type: "submission:cancel", submissionId: pending.id });
      if (!response.ok) setError(response.error.message);
    }
    setPending(null);
    setShowSubmission(false);
  };

  const submission = pending
    ? {
        title: pending.title,
        slug: pending.slug,
        difficulty: pending.difficulty,
        language: pending.language,
        repository: settings.repository,
        submittedAt: new Date(pending.submittedAt).toLocaleString(),
      }
    : null;

  return (
    <main className="w-80 bg-slate-50 p-3 text-sm text-slate-800">
      <header className="mb-3 flex items-center justify-between px-1">
        <h1 className="text-sm font-semibold text-slate-900">{EXTENSION_NAME}</h1>
        <button
          type="button"
          onClick={openSettings}
          className="text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          Settings
        </button>
      </header>

      <div className="mb-3 px-1">
        <GitHubStatus status={username ? "connected" : "disconnected"} compact />
      </div>

      {error && (
        <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-center text-sm text-slate-500">
          Loading extension state...
        </div>
      ) : submission && showSubmission ? (
        <SubmissionConfirmationCard
          submission={submission}
          phase={phase}
          githubConnected={Boolean(username && settings.repository)}
          error={error}
          onUpload={upload}
          onCancel={() => void cancel()}
          onDismiss={dismissResult}
          onOpenSettings={openSettings}
        />
      ) : showSubmission ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-5 text-center">
          <p className="text-sm font-medium text-slate-700">No accepted submission yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Submit an accepted Python solution on LeetCode to start a sync.
          </p>
          <button type="button" onClick={() => void refreshState()} className="mt-3 text-xs font-semibold text-slate-600 underline">
            Refresh
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-5 text-center">
          <p className="text-sm font-medium text-slate-700">Submission dismissed</p>
          <p className="mt-1 text-xs text-slate-500">No solution was uploaded.</p>
          <button
            type="button"
            onClick={() => {
              setShowSubmission(true);
              void refreshState();
            }}
            className="mt-3 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
          >
            Check for submission
          </button>
        </div>
      )}
    </main>
  );
}
