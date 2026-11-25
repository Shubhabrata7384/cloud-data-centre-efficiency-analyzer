import { Activity, Sparkles } from "lucide-react";
import { lazy, Suspense } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import type {
  NamedConfigurationInput,
  PowerCalculationRequest,
  PowerCalculationResponse,
} from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";

const LazyResultsDetails = lazy(() => import("./ResultsDetails"));
const LazyErrorBanner = lazy(() =>
  import("@/components/ui/ErrorBanner").then((m) => ({ default: m.ErrorBanner }))
);

export interface ResultsPanelProps {
  result: PowerCalculationResponse | null;
  payload?: PowerCalculationRequest | null;
  requestId: string | null;
  isLoading: boolean;
  saveDisabledReason?: string | null;
  error: ApiError | null;
  onDismissError?: () => void;
  onLoadReference?: () => void;
  onSendToCompare?: (named: NamedConfigurationInput) => void;
  onSaveHistory?: () => void;
  onSaveError?: (err: ApiError | null) => void;
}

export function ResultsPanel({
  result,
  payload = null,
  requestId,
  isLoading,
  saveDisabledReason = null,
  error,
  onDismissError,
  onLoadReference,
  onSendToCompare,
  onSaveHistory,
  onSaveError,
}: ResultsPanelProps) {
  if (isLoading && !result) {
    return (
      <Card ariaLive="polite">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Activity aria-hidden="true" className="h-4 w-4 text-accent" />
            <h2 className="text-base font-semibold text-text-primary">
              Computing Facility Telemetry…
            </h2>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-44 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error && !result) {
    return (
      <div className="space-y-4" aria-live="polite">
        <Suspense fallback={<Skeleton className="h-20 w-full" />}>
          <LazyErrorBanner title="Calculation Error" error={error} onDismiss={onDismissError} />
        </Suspense>
        <EmptyState
          data-testid="results-empty-state"
          icon={<Activity aria-hidden="true" className="h-5 w-5" />}
          title="No Calculation Result Available"
          description="Resolve the validation or server issue and resubmit to compute PUE, DCiE, and power shares."
        />
      </div>
    );
  }

  if (!result) {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Activity aria-hidden="true" className="h-4 w-4 text-accent" />
            <h2 className="text-base font-semibold text-text-primary">Efficiency Telemetry</h2>
          </div>
        </CardHeader>
        <CardContent>
          <EmptyState
            data-testid="results-empty-state"
            icon={<Activity aria-hidden="true" className="h-5 w-5" />}
            title="Ready for Facility Power Analysis"
            description="Enter facility power values and click Calculate Efficiency to view PUE, DCiE, and power share breakdowns."
            action={
              onLoadReference ? (
                <Button variant="secondary" size="sm" onClick={onLoadReference}>
                  <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Calculate Reference Example</span>
                </Button>
              ) : undefined
            }
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4" aria-live="polite">
      {error ? (
        <Suspense fallback={<Skeleton className="h-20 w-full" />}>
          <LazyErrorBanner title="Request Error" error={error} onDismiss={onDismissError} />
        </Suspense>
      ) : null}

      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <LazyResultsDetails
          result={result}
          payload={payload}
          requestId={requestId}
          isCalculating={isLoading}
          saveDisabledReason={saveDisabledReason}
          onSendToCompare={onSendToCompare ?? (() => undefined)}
          onSaveHistory={onSaveHistory}
          onSaveError={onSaveError}
        />
      </Suspense>
    </div>
  );
}
