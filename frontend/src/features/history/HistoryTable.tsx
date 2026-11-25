import {
  ArrowUpRight,
  Database,
  GitCompareArrows,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { PageIntro } from "@/components/layout/PageIntro";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/context/AuthContext";
import type { ComparisonSlotPayload } from "@/features/comparison/ComparisonPanel";
import { EfficiencyBadge } from "@/features/results/EfficiencyBadge";
import type { ConfigurationPageResponse, SavedConfigurationItem } from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import { formatDcie, formatPower, formatPue, formatTimestamp } from "@/lib/format";
import type { CalculatorFormValues } from "@/lib/validation/schemas";
import type { PageSize } from "@/query/queryClient";
import { AuthGateBanner } from "./AuthGate";
import { DeleteDialog } from "./DeleteDialog";
import { Pagination } from "./Pagination";
import { useConfigurationsList, useDeleteConfiguration } from "./useHistory";

function savedItemToFormValues(item: SavedConfigurationItem): CalculatorFormValues {
  const hasBreakdown =
    item.servers_power != null || item.storage_power != null || item.networking_power != null;

  return {
    configuration_name: item.configuration_name,
    unit: item.unit,
    use_breakdown: hasBreakdown,
    cross_check_direct_it: false,
    servers_power: item.servers_power != null ? String(item.servers_power) : "",
    storage_power: item.storage_power != null ? String(item.storage_power) : "",
    networking_power: item.networking_power != null ? String(item.networking_power) : "",
    it_equipment_power: String(item.it_equipment_power),
    cooling_power: String(item.cooling_power),
    total_facility_power: String(item.total_facility_power),
  };
}

function savedItemToSlotPayload(item: SavedConfigurationItem): ComparisonSlotPayload {
  return {
    configuration_name: item.configuration_name,
    unit: item.unit,
    it_equipment_power: String(item.it_equipment_power),
    cooling_power: String(item.cooling_power),
    total_facility_power: String(item.total_facility_power),
  };
}

export interface HistoryTableProps {
  pageData?: ConfigurationPageResponse | undefined;
  limit: PageSize;
  offset: number;
  isLoading?: boolean;
  isFetching?: boolean;
  queryError?: ApiError | null;
  deleteError?: ApiError | null;
  historyAuthRequired: boolean;
  readinessDegraded: boolean;
  onRefresh?: () => void;
  onLimitChange: (nextLimit: PageSize) => void;
  onOffsetChange: (nextOffset: number) => void;
  onLoadIntoCalculator: (values: CalculatorFormValues) => void;
  onSendToCompare: (payload: ComparisonSlotPayload) => void;
  onDeleteConfiguration?: (configId: number) => Promise<void>;
  onDismissDeleteError?: () => void;
}

export function HistoryTable({
  pageData: controlledPageData,
  limit,
  offset,
  isLoading: controlledIsLoading,
  isFetching: controlledIsFetching,
  queryError: controlledQueryError,
  deleteError: controlledDeleteError,
  historyAuthRequired,
  readinessDegraded,
  onRefresh: controlledOnRefresh,
  onLimitChange,
  onOffsetChange,
  onLoadIntoCalculator,
  onSendToCompare,
  onDeleteConfiguration,
  onDismissDeleteError,
}: HistoryTableProps) {
  const { isUnlocked, isReadOnlyKey, openAuthDialog, clearApiKeySession } = useAuth();
  const { pushToast } = useToast();
  const isAuthLocked = historyAuthRequired && !isUnlocked;
  const listQuery = useConfigurationsList({
    limit,
    offset,
    enabled: controlledPageData === undefined && !isAuthLocked,
  });
  const deleteConfigMutation = useDeleteConfiguration();
  const [confirmTarget, setConfirmTarget] = useState<SavedConfigurationItem | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [internalDeleteError, setInternalDeleteError] = useState<ApiError | null>(null);

  const pageData = controlledPageData !== undefined ? controlledPageData : listQuery.data?.data;
  const isLoading = controlledIsLoading !== undefined ? controlledIsLoading : listQuery.isLoading;
  const isFetching =
    controlledIsFetching !== undefined ? controlledIsFetching : listQuery.isFetching;
  const queryError = controlledQueryError !== undefined ? controlledQueryError : listQuery.error;
  const onRefresh = controlledOnRefresh ?? (() => void listQuery.refetch());
  const deleteError =
    controlledDeleteError !== undefined ? controlledDeleteError : internalDeleteError;
  const dismissDeleteError = onDismissDeleteError ?? (() => setInternalDeleteError(null));

  const isAuthInvalid = queryError?.status === 401;
  const isDisabledDb = pageData?.enabled === false;
  const writeDisabled =
    isAuthLocked || isAuthInvalid || isReadOnlyKey || readinessDegraded || Boolean(isDisabledDb);

  const items = pageData?.items ?? [];
  const total = pageData?.total ?? 0;

  const handleConfirmDelete = async (configId: number) => {
    setConfirmTarget(null);
    setDeletingId(configId);
    setInternalDeleteError(null);
    try {
      if (onDeleteConfiguration) {
        await onDeleteConfiguration(configId);
      } else {
        const res = await deleteConfigMutation.mutateAsync(configId);
        pushToast({
          tone: "success",
          title: "Configuration deleted",
          description: res.data.message,
          requestId: res.requestId,
        });
      }
    } catch (err) {
      if (!onDeleteConfiguration) {
        const apiErr = err as ApiError;
        setInternalDeleteError(apiErr);
        pushToast({
          tone: apiErr.status === 403 ? "warning" : "error",
          title: `Delete failed (${apiErr.code})`,
          description: apiErr.detail,
          requestId: apiErr.requestId,
        });
      }
    } finally {
      // Always reset pending state regardless of success or error
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageIntro
        title="Saved Configuration History"
        description="Inspect persisted data centre telemetry snapshots, reload profiles into the calculator, or compare configurations."
        statusMeta={
          <>
            <span className="rounded-full border border-border-subtle bg-bg-surface px-2.5 py-0.5 font-medium text-text-secondary">
              Storage: {isDisabledDb ? "Disabled" : "SQLite Ready"}
            </span>
            <span className="rounded-full border border-border-subtle bg-bg-surface px-2.5 py-0.5 font-medium text-text-secondary">
              Access:{" "}
              {historyAuthRequired
                ? isUnlocked
                  ? isReadOnlyKey
                    ? "Read-Only"
                    : "Unlocked"
                  : "Locked"
                : "Open"}
            </span>
          </>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Database aria-hidden="true" className="h-4 w-4 text-accent" />
              <div>
                <h2 className="text-base font-semibold text-text-primary">Configuration Records</h2>
                <p className="text-xs text-text-secondary">
                  Paginated repository snapshots with Decimal-accurate PUE and DCiE metrics.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {historyAuthRequired && !isUnlocked ? (
                <Button
                  variant="primary"
                  size="sm"
                  data-testid="history-header-unlock-btn"
                  onClick={() => openAuthDialog()}
                >
                  <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Connect API Key</span>
                </Button>
              ) : null}

              {historyAuthRequired && isUnlocked ? (
                <Button variant="outline" size="sm" onClick={clearApiKeySession}>
                  <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Lock Session</span>
                </Button>
              ) : null}

              <Button
                variant="secondary"
                size="sm"
                onClick={onRefresh}
                disabled={isAuthLocked || isFetching}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {isAuthLocked ? <AuthGateBanner /> : null}

          {isReadOnlyKey && !isAuthLocked ? (
            <div
              role="status"
              data-testid="readonly-mode-banner"
              className="alert-warning flex items-start gap-2.5 rounded-[var(--radius-control)] border p-3.5 text-xs"
            >
              <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold text-text-primary">
                  Read-Only API Key — Mutations Disabled
                </p>
                <p className="text-text-secondary">
                  Your session key permits reading history records, while saving and deleting
                  configurations are denied by the server (HTTP 403).
                </p>
              </div>
            </div>
          ) : null}

          {isDisabledDb ? (
            <EmptyState
              data-testid="history-disabled-state"
              icon={<Database aria-hidden="true" className="h-5 w-5" />}
              title="Configuration History Storage Disabled"
              description="History persistence is disabled on the backend (ENABLE_HISTORY_DB=false). Single calculations and comparisons remain available."
            />
          ) : null}

          {queryError && !isAuthLocked ? (
            <ErrorBanner
              title={
                queryError.status === 401
                  ? "Invalid API Key"
                  : "Failed to Load Configuration History"
              }
              error={queryError}
              onUnlock={queryError.status === 401 ? () => openAuthDialog() : undefined}
              onRetry={onRefresh}
            />
          ) : null}

          {deleteError ? (
            <ErrorBanner
              title="Delete Operation Failed"
              error={deleteError}
              onDismiss={dismissDeleteError}
            />
          ) : null}

          {!isAuthLocked && !isDisabledDb ? (
            <>
              {isLoading && items.length === 0 ? (
                <div className="space-y-2" role="status" aria-label="Loading configuration history">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : items.length === 0 ? (
                <EmptyState
                  data-testid="history-empty-state"
                  icon={<Database aria-hidden="true" className="h-5 w-5" />}
                  title="No Saved Configurations"
                  description="Save an evaluated configuration from the Calculate tab to persist it here for comparison and historical lookup."
                />
              ) : (
                <div className="overflow-x-auto rounded-[var(--radius-control)] border border-border-subtle">
                  <table className="w-full border-collapse text-left text-xs">
                    <caption className="sr-only">
                      Paginated table of saved data centre configurations
                    </caption>
                    <thead className="bg-bg-muted text-text-secondary">
                      <tr>
                        <th scope="col" className="px-3.5 py-2.5 font-semibold">
                          Configuration
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 font-semibold">
                          Created
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                          IT Power
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                          Cooling
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                          Total
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                          PUE
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                          DCiE
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 font-semibold">
                          Efficiency
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle bg-bg-surface">
                      {items.map((item) => {
                        const isDeletingRow = deletingId === item.id;
                        return (
                          <tr
                            key={item.id}
                            data-testid={`history-row-${item.id}`}
                            className="hover:bg-bg-muted/35"
                          >
                            <td className="px-3.5 py-2.5 font-semibold text-text-primary">
                              {item.configuration_name}
                            </td>
                            <td className="px-3.5 py-2.5 text-text-secondary whitespace-nowrap">
                              {formatTimestamp(item.created_at)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">
                              {formatPower(item.it_equipment_power, item.unit)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">
                              {formatPower(item.cooling_power, item.unit)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">
                              {formatPower(item.total_facility_power, item.unit)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-bold tabular-nums">
                              {formatPue(item.pue)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">
                              {formatDcie(item.dcie)}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <EfficiencyBadge
                                tier={item.efficiency_tier}
                                status={item.efficiency_status}
                              />
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => onLoadIntoCalculator(savedItemToFormValues(item))}
                                  aria-label={`Load ${item.configuration_name} into Calculator`}
                                >
                                  <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                                  <span>Load</span>
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => onSendToCompare(savedItemToSlotPayload(item))}
                                  aria-label={`Send ${item.configuration_name} to Compare`}
                                >
                                  <GitCompareArrows aria-hidden="true" className="h-3.5 w-3.5" />
                                  <span>Compare</span>
                                </Button>
                                <Button
                                  variant="danger"
                                  size="sm"
                                  disabled={writeDisabled || isDeletingRow}
                                  onClick={() => setConfirmTarget(item)}
                                  aria-label={`Delete ${item.configuration_name}`}
                                >
                                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                  <span>{isDeletingRow ? "Deleting…" : "Delete"}</span>
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <Pagination
                total={total}
                limit={limit}
                offset={offset}
                isFetching={isFetching}
                onLimitChange={onLimitChange}
                onOffsetChange={onOffsetChange}
              />
            </>
          ) : null}
        </CardContent>
      </Card>

      <DeleteDialog
        target={confirmTarget}
        isDeleting={deletingId !== null}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={(id) => void handleConfirmDelete(id)}
      />
    </div>
  );
}
