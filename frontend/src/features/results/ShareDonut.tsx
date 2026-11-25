import { lazy, Suspense } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import type { PowerUnit } from "@/lib/api/types";
import { formatPower, formatSharePercent } from "@/lib/format";

const LazyShareDonutChart = lazy(() => import("./ShareDonutChart"));

export interface ShareDonutProps {
  unit: PowerUnit;
  serversPower?: number | null;
  storagePower?: number | null;
  networkingPower?: number | null;
  itPower: number;
  coolingPower: number;
  otherPower: number;
  totalFacilityPower: number;
  itSharePercent: number;
  coolingSharePercent: number;
  otherSharePercent: number;
}

export function ShareDonut({
  unit,
  serversPower,
  storagePower,
  networkingPower,
  itPower,
  coolingPower,
  otherPower,
  totalFacilityPower,
  itSharePercent,
  coolingSharePercent,
  otherSharePercent,
}: ShareDonutProps) {
  const rows = [
    {
      key: "it",
      label: "IT Equipment",
      power: formatPower(itPower, unit),
      share: formatSharePercent(itSharePercent),
      swatch: "swatch-it",
    },
    {
      key: "cooling",
      label: "Cooling Overhead",
      power: formatPower(coolingPower, unit),
      share: formatSharePercent(coolingSharePercent),
      swatch: "swatch-cooling",
    },
    {
      key: "other",
      label: "Other Facility",
      power: formatPower(otherPower, unit),
      share: formatSharePercent(otherSharePercent),
      swatch: "swatch-other",
    },
  ];

  const subsystems = [
    { label: "Servers", val: serversPower },
    { label: "Storage", val: storagePower },
    { label: "Networking", val: networkingPower },
  ].filter((item) => item.val !== null && item.val !== undefined);

  return (
    <div className="space-y-4" data-testid="share-donut-section">
      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        <div className="rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/40 p-3.5">
          <Suspense fallback={<Skeleton className="h-56 w-full" />}>
            <LazyShareDonutChart
              itSharePercent={itSharePercent}
              coolingSharePercent={coolingSharePercent}
              otherSharePercent={otherSharePercent}
            />
          </Suspense>
        </div>

        <div className="space-y-3 min-w-0">
          <div className="overflow-x-auto rounded-[var(--radius-control)] border border-border-subtle">
            <table className="w-full border-collapse text-left text-xs">
              <caption className="sr-only">
                Power distribution table showing IT Equipment, Cooling, and Other Facility shares
              </caption>
              <thead className="bg-bg-muted text-text-secondary">
                <tr>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">
                    Segment
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                    Power ({unit})
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 text-right font-semibold">
                    Share
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle bg-bg-surface">
                {rows.map((row) => (
                  <tr key={row.key} className="hover:bg-bg-muted/35">
                    <td className="px-3.5 py-2.5 font-medium text-text-primary">
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${row.swatch}`}
                        />
                        <span>{row.label}</span>
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-text-primary">
                      {row.power}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-text-primary">
                      {row.share}
                    </td>
                  </tr>
                ))}
                <tr className="bg-bg-muted/70 font-semibold">
                  <td className="px-3.5 py-2.5 text-text-primary">Total Facility</td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums text-text-primary">
                    {formatPower(totalFacilityPower, unit)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums text-accent-hover">
                    100.00%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {subsystems.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-border-subtle bg-bg-muted/50 px-3 py-2 text-[11px] text-text-secondary">
              <span className="font-semibold text-text-primary">IT Subsystems:</span>
              {subsystems.map((item) => (
                <span key={item.label} className="tabular-nums">
                  {item.label}:{" "}
                  <strong className="text-text-primary">{formatPower(item.val, unit)}</strong>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
