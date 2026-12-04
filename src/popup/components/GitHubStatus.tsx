import type { GitHubConnectionStatus } from "@/shared/uiTypes";

interface GitHubStatusProps {
  status: GitHubConnectionStatus;
  compact?: boolean;
}

export function GitHubStatus({ status, compact = false }: GitHubStatusProps) {
  const connected = status === "connected";

  return (
    <div
      className={
        compact
          ? "flex items-center gap-1.5 text-xs text-slate-500"
          : "flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm"
      }
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${connected ? "bg-emerald-500" : "bg-slate-300"}`}
      />
      <span>{connected ? "GitHub connected" : "GitHub not connected"}</span>
    </div>
  );
}
