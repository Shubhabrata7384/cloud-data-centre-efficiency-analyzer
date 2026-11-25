import { Card, CardContent } from "@/components/ui/Card";
import type { PowerCalculationResponse } from "@/lib/api/types";
import { Decimal, toDecimalSafe } from "@/lib/decimal";
import { formatDcie, formatPue, formatSignedDelta } from "@/lib/format";
import { EfficiencyBadge } from "./EfficiencyBadge";
import { PueTierLadder } from "./PueTierLadder";

export function PueInsightCard({ result }: { result: PowerCalculationResponse }) {
  const pueDec = toDecimalSafe(result.pue) ?? new Decimal(1);
  const deltaDec = pueDec.minus(1);
  const isAtIdeal = deltaDec.isZero();
  const deltaText = isAtIdeal
    ? `${formatPue(0)} at ideal baseline`
    : `${formatSignedDelta(deltaDec, 4)} above ideal`;

  return (
    <Card className="border-l-4 border-l-accent">
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <span className="text-[11px] font-semibold tracking-wider text-text-muted uppercase">
              Power Usage Effectiveness (PUE)
            </span>
            <p className="text-xs text-text-secondary">
              Primary infrastructure efficiency ratio (Total Facility ÷ IT Load)
            </p>
          </div>
          <EfficiencyBadge tier={result.efficiency_tier} status={result.efficiency_status} />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center">
          <div className="space-y-3">
            <p
              data-testid="result-pue"
              className="text-4xl font-bold tracking-tight text-text-primary tabular-nums sm:text-5xl"
            >
              {formatPue(result.pue)}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="result-pue-ideal"
                className="inline-flex items-center rounded-full border border-border-subtle bg-bg-muted px-2.5 py-1 text-xs font-medium text-text-secondary tabular-nums"
              >
                Ideal: {formatPue(1)}
              </span>
              <span
                data-testid="result-pue-delta"
                className="inline-flex items-center rounded-full border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-semibold text-text-primary tabular-nums"
              >
                {deltaText}
              </span>
            </div>
          </div>

          <div className="rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/60 p-4 space-y-1.5">
            <span className="block text-[11px] font-semibold tracking-wider text-text-muted uppercase">
              DCiE Efficiency
            </span>
            <p
              data-testid="result-dcie"
              className="text-2xl font-bold tracking-tight text-text-primary tabular-nums sm:text-3xl"
            >
              {formatDcie(result.dcie)}
            </p>
            <p className="text-xs text-text-secondary">
              Share of facility power reaching IT equipment
            </p>
          </div>
        </div>

        <p className="border-t border-border-subtle pt-3.5 text-xs leading-relaxed text-text-secondary">
          {result.pue_explanation}
        </p>

        <PueTierLadder efficiencyTier={result.efficiency_tier} />
      </CardContent>
    </Card>
  );
}
