import type { AssetCondition, AssetStatus } from "../types";
import { ASSET_CONDITION_LABELS, ASSET_STATUS_LABELS } from "../types";

type StatusBadgeProps = { status: AssetStatus };
type ConditionBadgeProps = { condition: AssetCondition };

export function AssetStatusBadge({ status }: StatusBadgeProps) {
  const styles: Record<AssetStatus, string> = {
    ACTIVE:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300",
    INACTIVE:
      "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300",
    LOST:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300",
  };

  return (
    <span className={`inline-flex whitespace-nowrap items-center rounded-full border px-2.5 py-1 text-xs font-medium ${styles[status]}`}>
      <span className="mr-1.5 size-1.5 rounded-full bg-current" aria-hidden="true" />
      {ASSET_STATUS_LABELS[status]}
    </span>
  );
}

export function AssetConditionBadge({ condition }: ConditionBadgeProps) {
  const styles: Record<AssetCondition, string> = {
    NEW:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300",
    GOOD:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300",
    FAIR:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300",
    POOR:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300",
  };

  return (
    <span className={`inline-flex whitespace-nowrap items-center rounded-full border px-2.5 py-1 text-xs font-medium ${styles[condition]}`}>
      {ASSET_CONDITION_LABELS[condition]}
    </span>
  );
}
