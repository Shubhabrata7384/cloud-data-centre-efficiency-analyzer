import { BookmarkPlus, GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { PowerCalculationResponse } from "@/lib/api/types";

export interface ResultsToolbarProps {
  result: PowerCalculationResponse;
  requestId: string | null;
  isCalculating: boolean;
  isSaving: boolean;
  saveDisabledReason: string | null;
  onSendToCompare: () => void;
  onSaveHistory: () => void;
}

export function ResultsToolbar({
  result,
  requestId,
  isCalculating,
  isSaving,
  saveDisabledReason,
  onSendToCompare,
  onSaveHistory,
}: ResultsToolbarProps) {
  return (
    <div
      data-testid="results-toolbar"
      className="surface-card flex flex-col gap-3 border border-border-subtle bg-bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate text-base font-semibold text-text-primary">
            {result.configuration_name || "Untitled Facility Configuration"}
          </h2>
          <span className="rounded-full border border-border-subtle bg-bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-text-secondary">
            {result.unit}
          </span>
          {requestId ? (
            <span
              data-testid="result-request-id"
              className="rounded border border-border-subtle bg-bg-muted px-2 py-0.5 font-mono text-[11px] text-text-muted"
            >
              req: {requestId.slice(0, 12)}
            </span>
          ) : null}
        </div>
        {saveDisabledReason ? (
          <p className="text-[11px] text-text-muted">{saveDisabledReason}</p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onSendToCompare}
          disabled={isCalculating}
        >
          <GitCompareArrows aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Send to Compare</span>
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onSaveHistory}
          disabled={isCalculating || isSaving || Boolean(saveDisabledReason)}
          title={saveDisabledReason || "Save configuration to history"}
        >
          <BookmarkPlus aria-hidden="true" className="h-3.5 w-3.5" />
          <span>{isSaving ? "Saving…" : "Save to History"}</span>
        </Button>
      </div>
    </div>
  );
}
