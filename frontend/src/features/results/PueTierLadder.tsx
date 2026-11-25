import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { EFFICIENCY_TIERS } from "./EfficiencyBadge";

export function PueTierLadder({ efficiencyTier }: { efficiencyTier: string }) {
  const hasKnownTier = EFFICIENCY_TIERS.some((entry) => entry.tier === efficiencyTier);
  const activeTier = hasKnownTier ? efficiencyTier : "moderate";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-text-muted uppercase">
        <span>Efficiency Classification Tier</span>
      </div>
      <ol
        aria-label="Efficiency classification tiers"
        data-testid="pue-tier-ladder"
        className="grid grid-cols-1 gap-2 md:grid-cols-5"
      >
        {EFFICIENCY_TIERS.map((entry) => {
          const isActive = entry.tier === activeTier;
          return (
            <li
              key={entry.tier}
              aria-current={isActive ? "true" : undefined}
              data-testid={`tier-ladder-${entry.tier}`}
              className={cn(
                "flex items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs transition-colors duration-150 md:justify-center",
                isActive
                  ? cn(entry.badgeClass, "border-2 font-semibold shadow-2xs")
                  : "border-border-subtle bg-bg-muted/50 font-medium text-text-muted"
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                {isActive ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-border-strong"
                  />
                )}
                <span>{entry.label}</span>
              </span>
              {isActive ? <span className="sr-only"> (Current tier)</span> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
