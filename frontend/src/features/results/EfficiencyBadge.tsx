import { Badge, type BadgeTone } from "@/components/ui/Badge";

export interface EfficiencyTierDefinition {
  readonly tier: "ideal" | "very_efficient" | "efficient" | "moderate" | "inefficient";
  readonly label: string;
  readonly badgeClass: string;
  readonly tone: BadgeTone;
}

export const EFFICIENCY_TIERS: readonly EfficiencyTierDefinition[] = [
  {
    tier: "ideal",
    label: "Ideal",
    badgeClass: "tier-badge-ideal",
    tone: "ideal",
  },
  {
    tier: "very_efficient",
    label: "Very Efficient",
    badgeClass: "tier-badge-very-efficient",
    tone: "very_efficient",
  },
  {
    tier: "efficient",
    label: "Efficient",
    badgeClass: "tier-badge-efficient",
    tone: "efficient",
  },
  {
    tier: "moderate",
    label: "Moderate",
    badgeClass: "tier-badge-moderate",
    tone: "moderate",
  },
  {
    tier: "inefficient",
    label: "Inefficient",
    badgeClass: "tier-badge-inefficient",
    tone: "inefficient",
  },
] as const;

const TIER_TONE_MAP: Record<string, BadgeTone> = {
  ideal: "ideal",
  very_efficient: "very_efficient",
  efficient: "efficient",
  moderate: "moderate",
  inefficient: "inefficient",
};

export function EfficiencyBadge({
  tier,
  status,
  className,
}: {
  tier: string;
  status: string;
  className?: string;
}) {
  return (
    <Badge
      tone={TIER_TONE_MAP[tier] ?? "moderate"}
      data-testid="efficiency-badge"
      className={className}
    >
      {status}
    </Badge>
  );
}
