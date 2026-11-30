import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Calculator, Database, GitCompareArrows } from "lucide-react";
import { lazy, Suspense, useCallback, useId, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { PageIntro } from "@/components/layout/PageIntro";
import { Skeleton } from "@/components/ui/Skeleton";
import { TabBar, type TabDefinition, TabPanel } from "@/components/ui/Tabs";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import { getRuntimeConfig } from "@/config/runtime";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { CalculatorForm } from "@/features/calculator/CalculatorForm";
import { useCalculate } from "@/features/calculator/useCalculate";
import type { ComparisonSlotPayload } from "@/features/comparison/ComparisonPanel";
import { useReadiness } from "@/features/health/useReadiness";
import { ResultsPanel } from "@/features/results/ResultsPanel";
import type {
  DashboardTab,
  NamedConfigurationInput,
  PowerCalculationRequest,
  PowerCalculationResponse,
} from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import {
  type CalculatorFormValues,
  DEFAULT_CALCULATOR_VALUES,
  toCalculationPayload,
} from "@/lib/validation/schemas";
import { createAppQueryClient, DEFAULT_HISTORY_LIMIT, type PageSize } from "@/query/queryClient";

const LazyComparisonPanel = lazy(() =>
  import("@/features/comparison/ComparisonPanel").then((m) => ({ default: m.ComparisonPanel }))
);
const LazyHistoryTable = lazy(() =>
  import("@/features/history/HistoryTable").then((m) => ({ default: m.HistoryTable }))
);
const LazyAuthDialog = lazy(() =>
  import("@/features/history/AuthGate").then((m) => ({ default: m.AuthDialog }))
);

const TABS: ReadonlyArray<TabDefinition<DashboardTab>> = [
  {
    value: "calculate",
    label: "Calculate",
    icon: <Calculator aria-hidden="true" className="h-4 w-4" />,
  },
  {
    value: "compare",
    label: "Compare",
    icon: <GitCompareArrows aria-hidden="true" className="h-4 w-4" />,
  },
  {
    value: "history",
    label: "History",
    icon: <Database aria-hidden="true" className="h-4 w-4" />,
  },
];

function DashboardWorkspace() {
  const runtime = getRuntimeConfig();
  const { isUnlocked, isReadOnlyKey, authDialogOpen } = useAuth();
  const { pushToast } = useToast();
  const readinessQuery = useReadiness();
  const tabsId = useId();

  const historyAuthRequired =
    runtime.historyAuthRequired || readinessQuery.health?.history_auth_required === true;

  const [activeTab, setActiveTab] = useState<DashboardTab>("calculate");

  // Calculator & Results state
  const [formExternalValues, setFormExternalValues] = useState<CalculatorFormValues | null>(null);
  const [calcPayload, setCalcPayload] = useState<PowerCalculationRequest | null>(null);
  const [calcResult, setCalcResult] = useState<PowerCalculationResponse | null>(null);
  const [calcRequestId, setCalcRequestId] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<ApiError | null>(null);

  // Comparison state
  const [compareSlotCursor, setCompareSlotCursor] = useState<"A" | "B">("A");
  const [compareSlotUpdate, setCompareSlotUpdate] = useState<{
    slot: "A" | "B";
    data: ComparisonSlotPayload;
    nonce: number;
  } | null>(null);

  // History pagination state (default limit = 50 per spec)
  const [historyLimit, setHistoryLimit] = useState<PageSize>(DEFAULT_HISTORY_LIMIT);
  const [historyOffset, setHistoryOffset] = useState(0);

  const calculateMutation = useCalculate();

  const historyEnabled =
    (!historyAuthRequired || isUnlocked) && readinessQuery.health?.database !== "disabled";

  const handleCalculate = useCallback(
    (payload: PowerCalculationRequest) => {
      setCalcError(null);
      calculateMutation.mutate(payload, {
        onSuccess: (res) => {
          setCalcResult(res.data);
          setCalcPayload(payload);
          setCalcRequestId(res.requestId);
        },
        onError: (err) => {
          setCalcError(err);
          pushToast({
            tone: err.status === 429 || err.status === 401 ? "warning" : "error",
            title: `Calculation failed (${err.code})`,
            description: err.detail,
            requestId: err.requestId,
          });
        },
      });
    },
    [calculateMutation, pushToast]
  );

  const handleLoadReferenceAndCalculate = useCallback(() => {
    setFormExternalValues({ ...DEFAULT_CALCULATOR_VALUES });
    handleCalculate(toCalculationPayload(DEFAULT_CALCULATOR_VALUES));
  }, [handleCalculate]);

  const pushComparisonSlot = (data: ComparisonSlotPayload) => {
    const slot = compareSlotCursor;
    setCompareSlotUpdate({ slot, data, nonce: Date.now() });
    setCompareSlotCursor(slot === "A" ? "B" : "A");
    setActiveTab("compare");
  };

  const handleSendResultToCompare = (named: NamedConfigurationInput) => {
    pushComparisonSlot({
      configuration_name: named.configuration_name,
      unit: named.unit,
      it_equipment_power: String(named.it_equipment_power ?? calcResult?.it_equipment_power ?? ""),
      cooling_power: String(named.cooling_power),
      total_facility_power: String(named.total_facility_power),
    });
  };

  const handleLoadFromHistory = (values: CalculatorFormValues) => {
    setFormExternalValues(values);
    setActiveTab("calculate");
    handleCalculate(toCalculationPayload(values));
  };

  const saveDisabledReason = (() => {
    if (historyAuthRequired && !isUnlocked) {
      return "Connect an operator API key in the History tab to save configurations.";
    }
    if (isReadOnlyKey) {
      return "Read-only API key cannot save configurations.";
    }
    if (readinessQuery.readiness === "degraded") {
      return "Database readiness degraded; writes disabled.";
    }
    if (readinessQuery.readiness === "unavailable") {
      return "Backend unreachable; writes disabled.";
    }
    if (readinessQuery.health?.database === "disabled") {
      return "History storage is disabled on the backend.";
    }
    return null;
  })();

  return (
    <AppShell
      appName={runtime.appName}
      appVersion={runtime.appVersion}
      readiness={readinessQuery.readiness}
      health={readinessQuery.health}
      healthError={readinessQuery.error}
      healthRequestId={readinessQuery.requestId}
      healthFetching={readinessQuery.isFetching}
      onRetryHealth={() => void readinessQuery.refetch()}
      historyAuthRequired={historyAuthRequired}
      navigation={
        <TabBar
          idPrefix={tabsId}
          value={activeTab}
          onChange={setActiveTab}
          tabs={TABS}
          ariaLabel="Efficiency analyzer dashboard views"
        />
      }
    >
      <TabPanel idPrefix={tabsId} value={activeTab}>
        {activeTab === "calculate" ? (
          <>
            <PageIntro
              title="Power Efficiency Calculator"
              description="Evaluate PUE, DCiE, power shares, and optimization guidance."
              statusMeta={
                <span className="font-mono text-[11px] text-text-muted">
                  Precision 50 · ROUND_HALF_UP · 1 TW Ceiling
                </span>
              }
            />
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
              <div className="lg:sticky lg:top-[4.25rem]">
                <CalculatorForm
                  externalValues={formExternalValues}
                  serverError={calcError}
                  isCalculating={calculateMutation.isPending}
                  onCalculate={handleCalculate}
                  onClearResults={() => {
                    setCalcResult(null);
                    setCalcPayload(null);
                    setCalcError(null);
                    setCalcRequestId(null);
                  }}
                />
              </div>
              <div className="min-w-0">
                <ResultsPanel
                  result={calcResult}
                  payload={calcPayload}
                  requestId={calcRequestId}
                  isLoading={calculateMutation.isPending}
                  saveDisabledReason={saveDisabledReason}
                  error={calcError}
                  onDismissError={() => setCalcError(null)}
                  onLoadReference={handleLoadReferenceAndCalculate}
                  onSendToCompare={handleSendResultToCompare}
                  onSaveError={setCalcError}
                />
              </div>
            </div>
          </>
        ) : activeTab === "compare" ? (
          <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <LazyComparisonPanel
              historyAccessible={historyEnabled}
              externalSlotUpdate={compareSlotUpdate}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <LazyHistoryTable
              limit={historyLimit}
              offset={historyOffset}
              historyAuthRequired={historyAuthRequired}
              readinessDegraded={
                readinessQuery.readiness === "degraded" ||
                readinessQuery.readiness === "unavailable"
              }
              onLimitChange={(nextLimit) => {
                setHistoryLimit(nextLimit);
                setHistoryOffset(0);
              }}
              onOffsetChange={setHistoryOffset}
              onLoadIntoCalculator={handleLoadFromHistory}
              onSendToCompare={pushComparisonSlot}
            />
          </Suspense>
        )}
      </TabPanel>

      {authDialogOpen ? (
        <Suspense fallback={null}>
          <LazyAuthDialog />
        </Suspense>
      ) : null}
    </AppShell>
  );
}

export function App({ queryClient: providedClient }: { queryClient?: QueryClient }) {
  const [queryClient] = useState(() => providedClient ?? createAppQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <DashboardWorkspace />
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
