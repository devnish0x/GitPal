import type { ProblemSubmission, UploadPhase } from "@/shared/uiTypes";
import { ProblemDetails } from "./ProblemDetails";
import { UploadProgress } from "./UploadProgress";

interface SubmissionConfirmationCardProps {
  submission: ProblemSubmission;
  phase: UploadPhase;
  githubConnected: boolean;
  error: string | undefined;
  onUpload: () => void;
  onCancel: () => void;
  onDismiss: () => void;
  onOpenSettings: () => void;
}

export function SubmissionConfirmationCard({
  submission,
  phase,
  githubConnected,
  error,
  onUpload,
  onCancel,
  onDismiss,
  onOpenSettings,
}: SubmissionConfirmationCardProps) {
  if (phase === "success" || phase === "failure") {
    return (
      <UploadProgress
        phase={phase}
        repository={submission.repository}
        error={error}
        onDismiss={onDismiss}
      />
    );
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Accepted submission</p>
        <span className="size-2 rounded-full bg-emerald-500" aria-label="Accepted" />
      </div>

      <ProblemDetails submission={submission} />

      {phase === "uploading" ? (
        <div className="mt-4">
          <UploadProgress
            phase={phase}
            repository={submission.repository}
            error={undefined}
            onDismiss={onDismiss}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {!githubConnected && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs text-amber-800"
            >
              Connect GitHub and configure a repository in Settings.
            </button>
          )}
          <p className="text-sm text-slate-700">Upload this solution to GitHub?</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onUpload}
              disabled={!githubConnected}
              className="flex-1 rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Upload
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
