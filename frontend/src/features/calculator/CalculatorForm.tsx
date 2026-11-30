import { zodResolver } from "@hookform/resolvers/zod";
import { Calculator, ChevronDown, ChevronUp, RotateCcw, Sparkles } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { UnitSelect } from "@/components/ui/UnitSelect";
import type { PowerCalculationRequest, PowerUnit } from "@/lib/api/types";
import {
  assertTotalCoversLoad,
  formatFixedDecimal,
  isBlankInput,
  resolveItPower,
  sumDecimals,
  UNIT_CEILING_LABELS,
} from "@/lib/decimal";
import { type ApiError, mapFieldErrors } from "@/lib/errors";
import { formatPower } from "@/lib/format";
import {
  calculatorFormSchema,
  type CalculatorFormValues,
  DEFAULT_CALCULATOR_VALUES,
  EMPTY_CALCULATOR_VALUES,
  MAX_CONFIGURATION_NAME_LENGTH,
  toCalculationPayload,
} from "@/lib/validation/schemas";

export interface CalculatorFormProps {
  externalValues?: CalculatorFormValues | null;
  serverError: ApiError | null;
  isCalculating: boolean;
  onCalculate: (payload: PowerCalculationRequest) => void;
  onClearResults: () => void;
}

const KNOWN_FORM_FIELDS = new Set<keyof CalculatorFormValues>([
  "configuration_name",
  "unit",
  "servers_power",
  "storage_power",
  "networking_power",
  "it_equipment_power",
  "cooling_power",
  "total_facility_power",
]);

const SUBSYSTEM_FIELDS = ["servers_power", "storage_power", "networking_power"] as const;

export function CalculatorForm({
  externalValues,
  serverError,
  isCalculating,
  onCalculate,
  onClearResults,
}: CalculatorFormProps) {
  const {
    register,
    handleSubmit,
    watch,
    getValues,
    setValue,
    setError,
    clearErrors,
    reset,
    trigger,
    formState: { errors },
  } = useForm<CalculatorFormValues>({
    resolver: zodResolver(calculatorFormSchema),
    defaultValues: DEFAULT_CALCULATOR_VALUES,
    mode: "onBlur",
  });

  useEffect(() => {
    if (externalValues) {
      reset(externalValues);
      clearErrors();
    }
  }, [externalValues, reset, clearErrors]);

  useEffect(() => {
    if (serverError?.status !== 422 || serverError.errors.length === 0) return;
    const { fieldErrors } = mapFieldErrors(serverError.errors, KNOWN_FORM_FIELDS);
    for (const item of fieldErrors) {
      setError(item.field, { type: "server", message: item.message });
    }
  }, [serverError, setError]);

  const unit = watch("unit");
  const useBreakdown = watch("use_breakdown");
  const crossCheckDirect = watch("cross_check_direct_it");
  const serversPower = watch("servers_power");
  const storagePower = watch("storage_power");
  const networkingPower = watch("networking_power");
  const directItPower = watch("it_equipment_power");
  const coolingPower = watch("cooling_power");
  const totalPower = watch("total_facility_power");

  const hasSubsystems =
    useBreakdown &&
    (!isBlankInput(serversPower) || !isBlankInput(storagePower) || !isBlankInput(networkingPower));

  const subsystemSum = sumDecimals([serversPower, storagePower, networkingPower]);

  // Derive remaining Other Facility Power via Decimal arithmetic for form clarity only
  const derivedOtherDisplay = (() => {
    const itRes = resolveItPower(!hasSubsystems || crossCheckDirect ? directItPower : undefined, {
      unit,
      servers: useBreakdown ? serversPower : undefined,
      storage: useBreakdown ? storagePower : undefined,
      networking: useBreakdown ? networkingPower : undefined,
    });
    if (!itRes.ok || isBlankInput(coolingPower) || isBlankInput(totalPower)) {
      return "—";
    }
    const covers = assertTotalCoversLoad(totalPower, itRes.itPower, coolingPower, unit);
    if (!covers.ok) return "Invalid (< IT + Cooling)";
    return formatPower(covers.otherPower, unit);
  })();

  const handleCalculateSubmit = handleSubmit((values) => {
    clearErrors();
    onCalculate(toCalculationPayload(values));
  });

  const handleLoadReference = () => {
    reset(DEFAULT_CALCULATOR_VALUES);
    clearErrors();
    onCalculate(toCalculationPayload(DEFAULT_CALCULATOR_VALUES));
  };

  const handleClear = () => {
    reset({ ...EMPTY_CALCULATOR_VALUES, unit, use_breakdown: useBreakdown });
    clearErrors();
    onClearResults();
  };

  const handleDirectItChange = () => {
    if (getValues("cross_check_direct_it")) return;
    if (SUBSYSTEM_FIELDS.some((field) => !isBlankInput(getValues(field)))) {
      // Editing IT Equipment Power directly switches out of subsystem-driven mode unless cross-checking.
      for (const field of SUBSYSTEM_FIELDS) {
        setValue(field, "", { shouldValidate: false });
      }
      clearErrors([...SUBSYSTEM_FIELDS]);
    }
  };

  const handleSubsystemChange = () => {
    if (getValues("cross_check_direct_it")) return;
    const subsystemValues = SUBSYSTEM_FIELDS.map((field) => getValues(field));
    const anyFilled = subsystemValues.some((val) => !isBlankInput(val));
    const nextIt = anyFilled ? formatFixedDecimal(sumDecimals(subsystemValues)) : "";
    setValue("it_equipment_power", nextIt, { shouldValidate: false });
    clearErrors("it_equipment_power");
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator aria-hidden="true" className="h-4 w-4 text-accent" />
            <h2 className="text-base font-semibold text-text-primary">Facility Inputs</h2>
          </div>
          <span className="rounded-full border border-border-subtle bg-bg-muted px-2.5 py-0.5 font-mono text-[11px] text-text-muted">
            Max: {UNIT_CEILING_LABELS[unit]}
          </span>
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleCalculateSubmit} noValidate className="space-y-5">
          {/* Section 1: Identity & Unit */}
          <fieldset className="space-y-3">
            <legend className="text-[11px] font-semibold tracking-wider text-text-muted uppercase">
              Identity &amp; Unit
            </legend>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-1">
              <Input
                id="calc-config-name"
                label="Configuration Name (Optional)"
                type="text"
                maxLength={MAX_CONFIGURATION_NAME_LENGTH}
                placeholder="e.g., Frankfurt Pod A"
                error={errors.configuration_name?.message}
                {...register("configuration_name")}
              />

              <UnitSelect
                id="calc-power-unit"
                label="Power Unit"
                value={unit}
                disabled={isCalculating}
                onValueChange={(nextUnit: PowerUnit) => {
                  setValue("unit", nextUnit, { shouldValidate: true });
                  void trigger();
                }}
              />
            </div>
          </fieldset>

          {/* Section 2: Power Inputs */}
          <fieldset className="space-y-3 border-t border-border-subtle pt-4">
            <legend className="text-[11px] font-semibold tracking-wider text-text-muted uppercase">
              Power Inputs
            </legend>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-1">
              <Input
                id="calc-total-power"
                label={`Total Facility Power (${unit})`}
                type="text"
                inputMode="decimal"
                numeric
                placeholder="e.g., 800"
                hint="Must be >= IT Equipment + Cooling Power."
                error={errors.total_facility_power?.message}
                {...register("total_facility_power")}
              />

              <Input
                id="calc-it-power"
                label={`IT Equipment Power (${unit})`}
                type="text"
                inputMode="decimal"
                numeric
                placeholder="e.g., 500"
                hint={
                  hasSubsystems && !crossCheckDirect
                    ? `Synced from breakdown (${formatFixedDecimal(subsystemSum)} ${unit}); editing switches to direct IT input.`
                    : "Direct total IT load (> 0), or enter breakdown below."
                }
                error={errors.it_equipment_power?.message}
                {...register("it_equipment_power", { onChange: handleDirectItChange })}
              />

              <Input
                id="calc-cooling-power"
                label={`Cooling Power (${unit})`}
                type="text"
                inputMode="decimal"
                numeric
                placeholder="e.g., 200"
                hint="Enter 0 or positive value."
                error={errors.cooling_power?.message}
                {...register("cooling_power")}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="calc-other-power"
                  className="block text-xs font-medium text-text-primary"
                >
                  Other Facility Power ({unit})
                </label>
                <input
                  id="calc-other-power"
                  type="text"
                  readOnly
                  value={derivedOtherDisplay}
                  aria-readonly="true"
                  className="h-10 w-full rounded-ui border border-border-subtle bg-bg-muted px-3 text-sm text-text-secondary tabular-nums"
                />
                <p className="text-[11px] text-text-muted">Derived as Total − (IT + Cooling).</p>
              </div>
            </div>
          </fieldset>

          {/* Section 3: Optional IT Equipment Breakdown */}
          <section className="rounded-ui border border-border-subtle bg-bg-muted/60 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                data-testid="toggle-it-breakdown"
                aria-expanded={useBreakdown}
                onClick={() => {
                  setValue("use_breakdown", !useBreakdown, { shouldValidate: true });
                  void trigger();
                }}
                className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-text-primary hover:text-accent cursor-pointer"
              >
                <span>IT Equipment Breakdown (Optional)</span>
                {useBreakdown ? (
                  <ChevronUp aria-hidden="true" className="h-4 w-4 text-text-muted" />
                ) : (
                  <ChevronDown aria-hidden="true" className="h-4 w-4 text-text-muted" />
                )}
              </button>

              <span
                data-testid="it-breakdown-sum"
                className="text-xs font-semibold text-accent-hover tabular-nums"
              >
                Sum: {formatFixedDecimal(subsystemSum)} {unit}
              </span>
            </div>

            {useBreakdown ? (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
                  <Input
                    id="calc-servers-power"
                    label={`Servers (${unit})`}
                    type="text"
                    inputMode="decimal"
                    numeric
                    placeholder="Omitted"
                    error={errors.servers_power?.message}
                    {...register("servers_power", { onChange: handleSubsystemChange })}
                  />
                  <Input
                    id="calc-storage-power"
                    label={`Storage (${unit})`}
                    type="text"
                    inputMode="decimal"
                    numeric
                    placeholder="Omitted"
                    error={errors.storage_power?.message}
                    {...register("storage_power", { onChange: handleSubsystemChange })}
                  />
                  <Input
                    id="calc-networking-power"
                    label={`Networking (${unit})`}
                    type="text"
                    inputMode="decimal"
                    numeric
                    placeholder="Omitted"
                    error={errors.networking_power?.message}
                    {...register("networking_power", { onChange: handleSubsystemChange })}
                  />
                </div>

                <div className="flex flex-col gap-2 border-t border-border-subtle pt-2.5 text-[11px] text-text-muted">
                  <span>Blank breakdown fields stay omitted (null), not coerced to zero.</span>
                  <label className="inline-flex items-center gap-2 text-text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={crossCheckDirect}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setValue("cross_check_direct_it", checked, {
                          shouldValidate: true,
                        });
                        if (
                          !checked &&
                          SUBSYSTEM_FIELDS.some((field) => !isBlankInput(getValues(field)))
                        ) {
                          handleSubsystemChange();
                        }
                        void trigger();
                      }}
                      className="h-4 w-4 rounded border-border-strong accent-accent cursor-pointer"
                    />
                    <span>Cross-check direct IT (±0.0001)</span>
                  </label>
                </div>
              </div>
            ) : null}
          </section>

          {/* Section 4: Form Actions */}
          <div className="space-y-2.5 border-t border-border-subtle pt-4">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={isCalculating}
            >
              <Calculator aria-hidden="true" className="h-4 w-4" />
              <span>{isCalculating ? "Calculating…" : "Calculate Efficiency"}</span>
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={handleLoadReference}
              >
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Reference Example</span>
              </Button>

              <Button type="button" variant="ghost" size="sm" onClick={handleClear}>
                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
