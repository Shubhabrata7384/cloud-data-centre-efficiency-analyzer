import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeftRight, Award } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { PageIntro } from "@/components/layout/PageIntro";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { UnitSelect } from "@/components/ui/UnitSelect";
import { EfficiencyBadge } from "@/features/results/EfficiencyBadge";
import { Recommendations } from "@/features/results/Recommendations";
import { useConfigurationsList } from "@/features/history/useHistory";
import type {
  CompareConfigurationsRequest,
  CompareConfigurationsResponse,
  PowerUnit,
  SavedConfigurationItem,
} from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import { formatDcie, formatPower, formatPue } from "@/lib/format";
import {
  comparisonFormSchema,
  type ComparisonFormValues,
  MAX_CONFIGURATION_NAME_LENGTH,
} from "@/lib/validation/schemas";

const DEFAULT_COMPARISON_VALUES: ComparisonFormValues = {
  unit: "kW",
  configA: {
    configuration_name: "Configuration A: Traditional Facility",
    unit: "kW",
    it_equipment_power: "500",
    cooling_power: "250",
    total_facility_power: "900",
  },
  configB: {
    configuration_name: "Configuration B: Optimized Cooling",
    unit: "kW",
    it_equipment_power: "500",
    cooling_power: "100",
    total_facility_power: "650",
  },
};
import { DeltaChips } from "./DeltaChips";
import { TieBadge } from "./TieBadge";
import { useCompare } from "./useCompare";

const LazyComparisonCharts = lazy(() => import("./ComparisonCharts"));

export interface ComparisonSlotPayload {
  configuration_name: string;
  unit: PowerUnit;
  it_equipment_power: string;
  cooling_power: string;
  total_facility_power: string;
}

export interface ComparisonPanelProps {
  savedItems?: readonly SavedConfigurationItem[];
  historyAccessible: boolean;
  externalSlotUpdate: { slot: "A" | "B"; data: ComparisonSlotPayload; nonce: number } | null;
  comparison?: CompareConfigurationsResponse | null;
  isComparing?: boolean;
  error?: ApiError | null;
  requestId?: string | null;
  onRunCompare?: (payload: CompareConfigurationsRequest) => void;
  onDismissError?: () => void;
}

export function ComparisonPanel({
  savedItems: controlledSavedItems,
  historyAccessible,
  externalSlotUpdate,
  comparison: controlledComparison,
  isComparing: controlledIsComparing,
  error: controlledError,
  requestId: controlledRequestId,
  onRunCompare: controlledOnRunCompare,
  onDismissError: controlledOnDismissError,
}: ComparisonPanelProps) {
  const { pushToast } = useToast();
  const compareMutation = useCompare();
  const historyQuery = useConfigurationsList({
    limit: 50,
    offset: 0,
    enabled: controlledSavedItems === undefined && historyAccessible,
  });
  const savedItems = controlledSavedItems ?? historyQuery.data?.data.items ?? [];
  const showSavedDropdown =
    historyAccessible &&
    (controlledSavedItems !== undefined || Boolean(historyQuery.data?.data.enabled));
  const [internalResult, setInternalResult] = useState<CompareConfigurationsResponse | null>(null);
  const [internalRequestId, setInternalRequestId] = useState<string | null>(null);
  const [internalError, setInternalError] = useState<ApiError | null>(null);

  const comparison = controlledComparison !== undefined ? controlledComparison : internalResult;
  const isComparing =
    controlledIsComparing !== undefined ? controlledIsComparing : compareMutation.isPending;
  const error = controlledError !== undefined ? controlledError : internalError;
  const requestId = controlledRequestId !== undefined ? controlledRequestId : internalRequestId;
  const onDismissError = controlledOnDismissError ?? (() => setInternalError(null));
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    formState: { errors },
  } = useForm<ComparisonFormValues>({
    resolver: zodResolver(comparisonFormSchema),
    defaultValues: DEFAULT_COMPARISON_VALUES,
    mode: "onBlur",
  });

  const sharedUnit = watch("unit");

  useEffect(() => {
    if (!externalSlotUpdate) return;
    const { slot, data } = externalSlotUpdate;
    const prefix = slot === "A" ? "configA" : "configB";
    setValue("unit", data.unit, { shouldValidate: true });
    setValue("configA.unit", data.unit);
    setValue("configB.unit", data.unit);
    setValue(`${prefix}.configuration_name`, data.configuration_name, { shouldValidate: true });
    setValue(`${prefix}.it_equipment_power`, data.it_equipment_power, { shouldValidate: true });
    setValue(`${prefix}.cooling_power`, data.cooling_power, { shouldValidate: true });
    setValue(`${prefix}.total_facility_power`, data.total_facility_power, { shouldValidate: true });
    void trigger();
  }, [externalSlotUpdate, setValue, trigger]);

  const handleLoadSaved = (slot: "A" | "B", selectedId: string) => {
    const chosen = savedItems.find((item) => item.id === Number(selectedId));
    if (!chosen) return;
    const prefix = slot === "A" ? "configA" : "configB";
    setValue("unit", chosen.unit, { shouldValidate: true });
    setValue("configA.unit", chosen.unit);
    setValue("configB.unit", chosen.unit);
    setValue(`${prefix}.configuration_name`, chosen.configuration_name, { shouldValidate: true });
    setValue(`${prefix}.it_equipment_power`, String(chosen.it_equipment_power), {
      shouldValidate: true,
    });
    setValue(`${prefix}.cooling_power`, String(chosen.cooling_power), { shouldValidate: true });
    setValue(`${prefix}.total_facility_power`, String(chosen.total_facility_power), {
      shouldValidate: true,
    });
    void trigger();
  };

  const onSubmit = handleSubmit((values) => {
    const payload: CompareConfigurationsRequest = {
      configurations: [
        {
          configuration_name: values.configA.configuration_name.trim(),
          unit: values.unit,
          it_equipment_power: values.configA.it_equipment_power.trim(),
          cooling_power: values.configA.cooling_power.trim(),
          total_facility_power: values.configA.total_facility_power.trim(),
        },
        {
          configuration_name: values.configB.configuration_name.trim(),
          unit: values.unit,
          it_equipment_power: values.configB.it_equipment_power.trim(),
          cooling_power: values.configB.cooling_power.trim(),
          total_facility_power: values.configB.total_facility_power.trim(),
        },
      ],
    };

    if (controlledOnRunCompare) {
      controlledOnRunCompare(payload);
      return;
    }

    setInternalError(null);
    compareMutation.mutate(payload, {
      onSuccess: (res) => {
        setInternalResult(res.data);
        setInternalRequestId(res.requestId);
      },
      onError: (err) => {
        setInternalResult(null);
        setInternalError(err);
        pushToast({
          tone: "error",
          title: `Comparison failed (${err.code})`,
          description: err.detail,
          requestId: err.requestId,
        });
      },
    });
  });

  const renderSlotForm = (slot: "A" | "B") => {
    const key = slot === "A" ? "configA" : "configB";
    const slotErrors = errors[key];

    return (
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">Configuration {slot}</h3>
            {showSavedDropdown && savedItems.length > 0 ? (
              <select
                aria-label={`Load saved configuration into Configuration ${slot}`}
                defaultValue=""
                onChange={(e) => handleLoadSaved(slot, e.target.value)}
                className="h-10 w-full rounded-[var(--radius-control)] border border-border-strong bg-bg-surface px-3 text-xs text-text-primary cursor-pointer hover:border-text-muted sm:w-52"
              >
                <option value="">Load from History…</option>
                {savedItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.configuration_name} ({item.unit})
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            id={`compare-${slot}-name`}
            label="Configuration Name"
            type="text"
            maxLength={MAX_CONFIGURATION_NAME_LENGTH}
            error={slotErrors?.configuration_name?.message}
            {...register(`${key}.configuration_name`)}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              id={`compare-${slot}-it`}
              label={`IT Power (${sharedUnit})`}
              type="text"
              inputMode="decimal"
              numeric
              error={slotErrors?.it_equipment_power?.message}
              {...register(`${key}.it_equipment_power`)}
            />
            <Input
              id={`compare-${slot}-cooling`}
              label={`Cooling (${sharedUnit})`}
              type="text"
              inputMode="decimal"
              numeric
              error={slotErrors?.cooling_power?.message}
              {...register(`${key}.cooling_power`)}
            />
            <Input
              id={`compare-${slot}-total`}
              label={`Total Facility (${sharedUnit})`}
              type="text"
              inputMode="decimal"
              numeric
              error={slotErrors?.total_facility_power?.message}
              {...register(`${key}.total_facility_power`)}
            />
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <PageIntro
        title="Configuration Comparison"
        description="Compare two facility profiles under a shared power unit with delta metrics and tie detection."
        statusMeta={
          <>
            <span className="rounded-full border border-border-subtle bg-bg-surface px-2.5 py-0.5 font-medium text-text-secondary">
              Shared Unit Enforcement
            </span>
            <span className="rounded-full border border-border-subtle bg-bg-surface px-2.5 py-0.5 font-medium text-text-secondary">
              History Import: {historyAccessible ? "Enabled" : "Locked"}
            </span>
          </>
        }
      />

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold text-text-primary">Configuration Setup</h2>
              <p className="text-xs text-text-secondary">
                Compare two data centre configurations using a shared unit and 50-digit Decimal
                precision.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="compare-unit-select"
                  className="text-xs font-medium text-text-secondary"
                >
                  Unit
                </label>
                <UnitSelect
                  id="compare-unit-select"
                  value={sharedUnit}
                  compact
                  selectSize="sm"
                  className="w-24"
                  onValueChange={(next: PowerUnit) => {
                    setValue("unit", next, { shouldValidate: true });
                    setValue("configA.unit", next);
                    setValue("configB.unit", next);
                    void trigger();
                  }}
                />
              </div>

              <Button type="submit" variant="primary" disabled={isComparing}>
                <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
                <span>{isComparing ? "Comparing…" : "Compare Configurations"}</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {renderSlotForm("A")}
          {renderSlotForm("B")}
        </div>
      </form>

      <ErrorBanner title="Comparison Failed" error={error} onDismiss={onDismissError} />

      {isComparing && !comparison ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      ) : null}

      {!comparison && !isComparing ? (
        <EmptyState
          data-testid="comparison-empty-state"
          icon={<ArrowLeftRight aria-hidden="true" className="h-5 w-5" />}
          title="No Comparison Executed Yet"
          description="Adjust Configuration A and Configuration B values above and click Compare Configurations to evaluate PUE spread, DCiE delta, and tie detection."
        />
      ) : null}

      {comparison ? (
        <div className="space-y-5" aria-live="polite">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-text-primary">Comparison Outcome</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {comparison.is_tie ? (
                    <TieBadge />
                  ) : (
                    <Badge tone="success" data-testid="winner-badge">
                      <Award aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Winner: {comparison.best_configuration}</span>
                    </Badge>
                  )}
                  {requestId ? (
                    <span className="rounded border border-border-subtle bg-bg-muted px-2 py-0.5 font-mono text-[11px] text-text-secondary">
                      req: {requestId.slice(0, 12)}
                    </span>
                  ) : null}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              <DeltaChips comparison={comparison} />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {comparison.results.map((item, idx) => {
                  const isWinner =
                    !comparison.is_tie && item.configuration_name === comparison.best_configuration;
                  return (
                    <div
                      key={item.configuration_name || `cmp-${idx}`}
                      data-testid={`comparison-card-${idx}`}
                      className="rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/45 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="truncate text-sm font-semibold text-text-primary">
                            {item.configuration_name || `Configuration ${idx + 1}`}
                          </h4>
                          <p className="text-[11px] text-text-muted">
                            Slot {idx === 0 ? "A" : "B"}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {comparison.is_tie ? (
                            <Badge tone="info">Tie</Badge>
                          ) : isWinner ? (
                            <Badge tone="success">Winner</Badge>
                          ) : null}
                          <EfficiencyBadge
                            tier={item.efficiency_tier}
                            status={item.efficiency_status}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-control)] border border-border-subtle bg-bg-surface p-3">
                        <div>
                          <span className="text-[11px] text-text-muted">PUE</span>
                          <p className="text-lg font-bold text-text-primary tabular-nums">
                            {formatPue(item.pue)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-text-muted">DCiE</span>
                          <p className="text-lg font-bold text-text-primary tabular-nums">
                            {formatDcie(item.dcie)}
                          </p>
                        </div>
                      </div>

                      <dl className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex justify-between gap-2">
                          <dt className="text-text-secondary">IT Power:</dt>
                          <dd className="font-medium tabular-nums text-text-primary">
                            {formatPower(item.it_equipment_power, comparison.unit)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-text-secondary">Cooling:</dt>
                          <dd className="font-medium tabular-nums text-text-primary">
                            {formatPower(item.cooling_power, comparison.unit)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-text-secondary">Other:</dt>
                          <dd className="font-medium tabular-nums text-text-primary">
                            {formatPower(item.other_facility_power, comparison.unit)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-text-secondary">Total:</dt>
                          <dd className="font-semibold tabular-nums text-text-primary">
                            {formatPower(item.total_facility_power, comparison.unit)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>

              <div className="overflow-x-auto rounded-[var(--radius-control)] border border-border-subtle">
                <table className="w-full border-collapse text-left text-xs">
                  <caption className="sr-only">Side-by-side comparison metrics table</caption>
                  <thead className="bg-bg-muted text-text-secondary">
                    <tr>
                      <th scope="col" className="px-3.5 py-2.5 font-semibold">
                        Configuration
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                        IT Power
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                        Cooling
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                        Other
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                        Total Facility
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                        PUE
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                        DCiE
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 font-semibold">
                        Tier
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle bg-bg-surface">
                    {comparison.results.map((row, idx) => (
                      <tr
                        key={row.configuration_name || `row-${idx}`}
                        className="hover:bg-bg-muted/35"
                      >
                        <td className="px-3.5 py-2.5 font-semibold text-text-primary">
                          {row.configuration_name || `Configuration ${idx + 1}`}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">
                          {formatPower(row.it_equipment_power, comparison.unit)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">
                          {formatPower(row.cooling_power, comparison.unit)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">
                          {formatPower(row.other_facility_power, comparison.unit)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">
                          {formatPower(row.total_facility_power, comparison.unit)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-bold tabular-nums">
                          {formatPue(row.pue)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">
                          {formatDcie(row.dcie)}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <EfficiencyBadge
                            tier={row.efficiency_tier}
                            status={row.efficiency_status}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Suspense fallback={<Skeleton className="h-72 w-full" />}>
            <LazyComparisonCharts comparison={comparison} />
          </Suspense>

          <Recommendations
            title="Comparative Recommendations"
            recommendations={comparison.recommendations}
          />
        </div>
      ) : null}
    </div>
  );
}
