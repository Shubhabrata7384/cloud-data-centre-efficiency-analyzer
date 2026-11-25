import { Scale, TrendingDown, TrendingUp } from "lucide-react";
import type { CompareConfigurationsResponse } from "@/lib/api/types";
import { formatDcie, formatPower, formatPue } from "@/lib/format";

export function DeltaChips({ comparison }: { comparison: CompareConfigurationsResponse }) {
  if (comparison.is_tie) {
    return (
      <div
        data-testid="tie-delta-summary"
        className="alert-info flex items-start gap-2.5 rounded-[var(--radius-control)] border p-4 text-xs"
      >
        <Scale aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1">
          <p className="font-semibold text-text-primary">
            Identical Efficiency (Tie) — PUE {formatPue(comparison.best_pue)} · DCiE{" "}
            {formatDcie(comparison.best_dcie)}
          </p>
          <p className="text-text-secondary">
            Both configurations achieve identical efficiency with zero PUE or DCiE spread. Adjust
            cooling or non-IT facility overhead to evaluate efficiency gains.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="delta-chips" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/50 p-3.5">
        <p className="text-[11px] font-semibold tracking-wider text-text-muted uppercase">
          PUE Spread
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-text-primary tabular-nums">
          <TrendingDown aria-hidden="true" className="h-4 w-4 text-status-success" />
          <span>{formatPue(comparison.pue_spread)}</span>
        </p>
        <p className="mt-0.5 text-[11px] text-text-secondary tabular-nums">
          {formatPue(comparison.best_pue)} vs {formatPue(comparison.worst_pue)}
        </p>
      </div>

      <div className="rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/50 p-3.5">
        <p className="text-[11px] font-semibold tracking-wider text-text-muted uppercase">
          DCiE Advantage
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-status-success tabular-nums">
          <TrendingUp aria-hidden="true" className="h-4 w-4" />
          <span>+{formatDcie(comparison.dcie_spread)}</span>
        </p>
        <p className="mt-0.5 text-[11px] text-text-secondary tabular-nums">
          {formatDcie(comparison.best_dcie)} vs {formatDcie(comparison.worst_dcie)}
        </p>
      </div>

      <div className="rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/50 p-3.5">
        <p className="text-[11px] font-semibold tracking-wider text-text-muted uppercase">
          Facility Power Savings
        </p>
        <p className="mt-1 text-lg font-bold text-accent-hover tabular-nums">
          {comparison.equal_it_load &&
          comparison.facility_power_difference !== null &&
          comparison.facility_power_difference !== undefined
            ? formatPower(comparison.facility_power_difference, comparison.unit)
            : "N/A (Unequal IT)"}
        </p>
        <p className="mt-0.5 text-[11px] text-text-secondary">
          {comparison.equal_it_load
            ? "Equal IT load power delta"
            : "Requires equal IT load to compare absolute power"}
        </p>
      </div>
    </div>
  );
}
