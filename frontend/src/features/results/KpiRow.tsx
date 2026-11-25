import { Activity, Cpu, Gauge, Thermometer } from "lucide-react";
import type { PowerCalculationResponse } from "@/lib/api/types";
import { formatPower, formatSharePercent } from "@/lib/format";

export function KpiRow({ result }: { result: PowerCalculationResponse }) {
  const kpis = [
    {
      key: "total",
      label: "Total Facility Power",
      value: formatPower(result.total_facility_power, result.unit),
      caption: "100.00% facility baseline",
      testId: "result-total-power",
      Icon: Gauge,
      iconClass: "text-text-secondary",
    },
    {
      key: "it",
      label: "IT Equipment Power",
      value: formatPower(result.it_equipment_power, result.unit),
      caption: `${formatSharePercent(result.it_share_percent)} of facility`,
      testId: "result-it-power",
      Icon: Cpu,
      iconClass: "text-accent",
    },
    {
      key: "cooling",
      label: "Cooling Power",
      value: formatPower(result.cooling_power, result.unit),
      caption: `${formatSharePercent(result.cooling_share_percent)} of facility`,
      testId: "result-cooling-power",
      Icon: Thermometer,
      iconClass: "text-status-success",
    },
    {
      key: "other",
      label: "Other Facility Power",
      value: formatPower(result.other_facility_power, result.unit),
      caption: `${formatSharePercent(result.other_share_percent)} of facility`,
      testId: "result-other-power",
      Icon: Activity,
      iconClass: "text-amber-accent",
    },
  ] as const;

  return (
    <div
      data-testid="kpi-row"
      className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2 xl:grid-cols-4"
    >
      {kpis.map(({ key, label, value, caption, testId, Icon, iconClass }) => (
        <div
          key={key}
          className="surface-card flex flex-col justify-between gap-2 border border-border-subtle bg-bg-surface p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">{label}</span>
            <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${iconClass}`} />
          </div>
          <div className="space-y-0.5 min-w-0">
            <p
              data-testid={testId}
              className="truncate text-lg font-bold tracking-tight text-text-primary tabular-nums sm:text-xl"
              title={value}
            >
              {value}
            </p>
            <p className="text-[11px] text-text-muted tabular-nums">{caption}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
