import { formatRatio } from "@/features/progress/utils/progress-stats";
import { ProgressBar } from "@/shared/components/ui/progress-bar";

type ProgressSummaryProps = { completed: number; total: number };

/** "X of 407 trips done" headline with a progress bar. Works in server and client components. */
export function ProgressSummary({ completed, total }: ProgressSummaryProps) {
  const ratio = total === 0 ? 0 : completed / total;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1" aria-live="polite">
        <span className="text-lg font-semibold">
          {completed} of {total} trips done
        </span>
        <span className="text-sm text-muted-foreground">{formatRatio(ratio)} of India explored</span>
      </p>
      <ProgressBar value={ratio} label="Trips completed" />
    </div>
  );
}
