import { Activity, AlertTriangle, WifiOff } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { HealthResponse } from "@/lib/api/types";
import type { ServiceReadinessState } from "./useReadiness";

export interface HealthBadgeProps {
  readiness: ServiceReadinessState;
  health?: HealthResponse;
}

const STATE_CONFIG: Record<
  ServiceReadinessState,
  { label: string; tone: BadgeTone; Icon: typeof Activity }
> = {
  checking: { label: "Checking", tone: "neutral", Icon: Activity },
  operational: { label: "Operational", tone: "success", Icon: Activity },
  degraded: { label: "Degraded", tone: "warning", Icon: AlertTriangle },
  unavailable: { label: "Unavailable", tone: "error", Icon: WifiOff },
};

export function HealthBadge({ readiness, health }: HealthBadgeProps) {
  const cfg = STATE_CONFIG[readiness];
  const Icon = cfg.Icon;

  const detailSuffix =
    readiness === "operational"
      ? health?.database === "disabled"
        ? "History Disabled"
        : "SQLite Ready"
      : readiness === "degraded"
        ? "DB Probe Failed"
        : readiness === "unavailable"
          ? "Backend Offline"
          : "Probing…";

  return (
    <div role="status" aria-live="polite" data-testid="health-badge">
      <Badge tone={cfg.tone}>
        <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        <span>
          {cfg.label} · {detailSuffix}
        </span>
      </Badge>
    </div>
  );
}
