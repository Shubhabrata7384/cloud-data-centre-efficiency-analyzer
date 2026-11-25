import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import type {
  NamedConfigurationInput,
  PowerCalculationRequest,
  PowerCalculationResponse,
} from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import { KpiRow } from "./KpiRow";
import { PueInsightCard } from "./PueInsightCard";
import { Recommendations } from "./Recommendations";
import { ResultsToolbar } from "./ResultsToolbar";
import { ShareDonut } from "./ShareDonut";
import { useSaveConfiguration } from "./useSaveConfiguration";

export default function ResultsDetails({
  result,
  payload,
  requestId,
  isCalculating,
  saveDisabledReason,
  onSendToCompare,
  onSaveHistory,
  onSaveError,
}: {
  result: PowerCalculationResponse;
  payload: PowerCalculationRequest | null;
  requestId: string | null;
  isCalculating: boolean;
  saveDisabledReason: string | null;
  onSendToCompare: (named: NamedConfigurationInput) => void;
  onSaveHistory?: () => void;
  onSaveError?: (err: ApiError | null) => void;
}) {
  const { pushToast } = useToast();
  const createConfigMutation = useSaveConfiguration();

  const resolveNamedPayload = (actionLabel: string): NamedConfigurationInput | null => {
    const inputEl = document.getElementById("calc-config-name") as HTMLInputElement | null;
    const cleanName = (result.configuration_name || inputEl?.value || "").trim();
    if (!cleanName) {
      pushToast({
        tone: "warning",
        title: "Configuration name required",
        description: `Enter a configuration name before ${actionLabel}.`,
      });
      inputEl?.focus();
      return null;
    }

    const base: PowerCalculationRequest = payload ?? {
      unit: result.unit,
      servers_power: result.servers_power ?? undefined,
      storage_power: result.storage_power ?? undefined,
      networking_power: result.networking_power ?? undefined,
      it_equipment_power:
        result.servers_power == null &&
        result.storage_power == null &&
        result.networking_power == null
          ? String(result.it_equipment_power)
          : undefined,
      cooling_power: String(result.cooling_power),
      total_facility_power: String(result.total_facility_power),
    };

    return { ...base, configuration_name: cleanName };
  };

  const handleSave = () => {
    if (onSaveHistory) {
      onSaveHistory();
      return;
    }
    const named = resolveNamedPayload("saving to history");
    if (!named) return;

    onSaveError?.(null);
    createConfigMutation.mutate(named, {
      onSuccess: (res) => {
        pushToast({
          tone: "success",
          title: "Configuration saved",
          description: `Saved '${res.data.configuration_name}' (#${res.data.id}).`,
          requestId: res.requestId,
        });
      },
      onError: (err) => {
        onSaveError?.(err);
        pushToast({
          tone: err.status === 403 || err.status === 401 ? "warning" : "error",
          title: `Save failed (${err.code})`,
          description: err.detail,
          requestId: err.requestId,
        });
      },
    });
  };

  const handleCompare = () => {
    const named = resolveNamedPayload("sending to compare");
    if (named) onSendToCompare(named);
  };

  return (
    <div className="space-y-4">
      <ResultsToolbar
        result={result}
        requestId={requestId}
        isCalculating={isCalculating}
        isSaving={createConfigMutation.isPending}
        saveDisabledReason={saveDisabledReason}
        onSendToCompare={handleCompare}
        onSaveHistory={handleSave}
      />

      <KpiRow result={result} />

      <PueInsightCard result={result} />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">
              Facility Power Share Breakdown
            </h3>
            <span className="rounded-full border border-border-subtle bg-bg-muted px-2.5 py-0.5 text-xs font-semibold text-accent-hover tabular-nums">
              Total: 100.00%
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <ShareDonut
            unit={result.unit}
            serversPower={result.servers_power}
            storagePower={result.storage_power}
            networkingPower={result.networking_power}
            itPower={result.it_equipment_power}
            coolingPower={result.cooling_power}
            otherPower={result.other_facility_power}
            totalFacilityPower={result.total_facility_power}
            itSharePercent={result.it_share_percent}
            coolingSharePercent={result.cooling_share_percent}
            otherSharePercent={result.other_share_percent}
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4">
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-text-primary">Calculation Explanation</h3>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs leading-relaxed text-text-primary">
            <p data-testid="pue-explanation">{result.pue_explanation}</p>
            <p data-testid="dcie-explanation" className="text-text-secondary">
              {result.dcie_explanation}
            </p>
            <p className="rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/60 px-3.5 py-2.5 text-text-secondary">
              {result.ideal_pue_note}
            </p>
          </CardContent>
        </Card>

        <Recommendations recommendations={result.recommendations} />
      </div>
    </div>
  );
}
