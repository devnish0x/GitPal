import type { Difficulty, ProblemSubmission } from "@/shared/uiTypes";

interface ProblemDetailsProps {
  submission: ProblemSubmission;
}

const difficultyStyles: Record<Difficulty, string> = {
  Easy: "text-emerald-700",
  Medium: "text-amber-700",
  Hard: "text-red-700",
};

export function ProblemDetails({ submission }: ProblemDetailsProps) {
  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Problem</p>
        <h2 className="mt-1 text-base font-semibold leading-5 text-slate-900">{submission.title}</h2>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {submission.difficulty && (
          <span className={`font-medium ${difficultyStyles[submission.difficulty]}`}>
            {submission.difficulty}
          </span>
        )}
        <span className="rounded border border-sky-200 bg-sky-50 px-2 py-1 font-medium text-sky-700">
          {submission.language}
        </span>
        <span className="text-slate-400">{submission.submittedAt}</span>
      </div>

      <div className="border-t border-slate-100 pt-3">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Repository</p>
        <p className="mt-1 truncate font-mono text-xs text-slate-700">{submission.repository}</p>
      </div>
    </div>
  );
}
