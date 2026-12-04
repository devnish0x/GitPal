import type { UploadPhase } from "@/shared/uiTypes";

interface UploadProgressProps {
  phase: UploadPhase;
  repository: string;
  error: string | undefined;
  onDismiss: () => void;
}

export function UploadProgress({ phase, repository, error, onDismiss }: UploadProgressProps) {
  if (phase === "idle") return null;

  if (phase === "uploading") {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3" role="status">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <span className="size-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
          Syncing solution...
        </div>
        <p className="mt-1 truncate pl-5 text-xs text-slate-500">{repository}</p>
      </div>
    );
  }

  const success = phase === "success";
  return (
    <div
      className={`rounded-md border px-3 py-3 ${
        success ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
      }`}
      role={success ? "status" : "alert"}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`text-sm font-semibold ${success ? "text-emerald-800" : "text-red-800"}`}>
            {success ? "Solution uploaded" : "Upload failed"}
          </p>
          <p className={`mt-1 text-xs ${success ? "text-emerald-700" : "text-red-700"}`}>
            {success ? `Confirmed in ${repository}` : error ?? "The repository did not confirm the upload."}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          Close
        </button>
      </div>
    </div>
  );
}
