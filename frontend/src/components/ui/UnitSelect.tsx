import type { SelectHTMLAttributes } from "react";
import type { PowerUnit } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { POWER_UNITS, UNIT_LABELS } from "@/lib/decimal";

export interface UnitSelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "value" | "onChange"
> {
  value: PowerUnit;
  onValueChange: (unit: PowerUnit) => void;
  label?: string;
  compact?: boolean;
  selectSize?: "sm" | "md";
}

export function UnitSelect({
  id,
  value,
  onValueChange,
  label,
  compact = false,
  selectSize = "md",
  className,
  ...props
}: UnitSelectProps) {
  return (
    <div className={label ? "space-y-1.5" : undefined}>
      {label && id ? (
        <label htmlFor={id} className="block text-xs font-medium text-text-primary">
          {label}
        </label>
      ) : null}
      <select
        id={id}
        value={value}
        onChange={(e) => onValueChange(e.target.value as PowerUnit)}
        className={cn(
          "h-10 w-full rounded-ui border border-border-strong bg-bg-surface px-3 text-text-primary transition-colors cursor-pointer hover:border-text-muted focus-visible:border-focus-ring disabled:cursor-not-allowed disabled:bg-bg-muted disabled:opacity-70",
          selectSize === "sm" ? "text-xs" : "text-sm",
          className
        )}
        {...props}
      >
        {POWER_UNITS.map((unit) => (
          <option key={unit} value={unit}>
            {compact ? unit : UNIT_LABELS[unit]}
          </option>
        ))}
      </select>
    </div>
  );
}
