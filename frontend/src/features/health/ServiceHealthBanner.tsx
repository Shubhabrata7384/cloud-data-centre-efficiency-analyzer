import { AlertTriangle, RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { HealthResponse } from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import type { ServiceReadinessState } from "./useReadiness";

export function ServiceHealthBanner({
  readiness,
  health,
  error,
  requestId,
  isFetching,
  onRetry,
}: {
  readiness: ServiceReadinessState;
  health?: HealthResponse;
  error: ApiError | null;
  requestId: string | null;
  isFetching: boolean;
  onRetry: () => void;
}) {
  if (readiness !== "degraded" && readiness !== "unavailable") {
    return null;
  }

  const isUnavailable = readiness === "unavailable";

  return (
    <div
      role="alert"
      data-testid="service-health-banner"
      className={
        isUnavailable
          ? "alert-error border-b px-4 py-3 text-xs"
          : "alert-warning border-b px-4 py-3 text-xs"
      }
    >
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-0 sm:px-2">
        <div className="flex items-start gap-2.5">
          {isUnavailable ? (
            <WifiOff aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div className="space-y-1">
            <p className="font-semibold text-text-primary">
              {isUnavailable
                ? "Service Unavailable — Cannot Reach Backend Readiness Probe"
                : "Service Degraded — Persistence Readiness Probe Failed"}
            </p>
            <p className="text-text-secondary">
              {health?.detail ||
                error?.detail ||
                "Readiness probe failed. Calculations may be unaffected, while saved configuration persistence is unavailable."}
              {health ? (
                <span className="ml-2 font-mono text-[11px] text-text-primary">
                  (db: {health.database}, ok: {String(health.database_ok)})
                </span>
              ) : null}
            </p>
            {requestId ? (
              <p className="font-mono text-[11px] text-text-secondary">
                Request ID:{" "}
                <code data-testid="health-request-id" className="text-text-primary">
                  {requestId}
                </code>
              </p>
            ) : null}
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          disabled={isFetching}
          data-testid="health-retry-btn"
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
          />
          <span>{isFetching ? "Retrying…" : "Retry Probe"}</span>
        </Button>
      </div>
    </div>
  );
}
