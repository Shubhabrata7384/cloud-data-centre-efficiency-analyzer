import type { PowerUnit } from "./api/types";
import { Decimal, toDecimalSafe } from "./decimal";

const powerFormatter = /* @__PURE__ */ new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 6,
});

const pueFormatter = /* @__PURE__ */ new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

const percentFormatter = /* @__PURE__ */ new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const timestampFormatter = /* @__PURE__ */ new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDecimalWithIntl(formatter: Intl.NumberFormat, value: Decimal): string {
  const fixed = value.isZero() ? "0" : value.toFixed();
  return formatter.format(fixed as unknown as number);
}

/**
 * Format power value using Intl.NumberFormat (up to 6 decimal places, trimmed).
 */
export function formatPower(
  value: number | string | Decimal | null | undefined,
  unit?: PowerUnit
): string {
  if (value === null || value === undefined) {
    return "—";
  }
  const dec = toDecimalSafe(value);
  if (!dec) {
    return unit ? `0 ${unit}` : "0";
  }
  const rounded = dec.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  const formatted = formatDecimalWithIntl(powerFormatter, rounded);
  return unit ? `${formatted} ${unit}` : formatted;
}

/**
 * Format PUE to 4 decimal places using Intl.NumberFormat.
 */
export function formatPue(value: number | string | Decimal | null | undefined): string {
  if (value === null || value === undefined) {
    return "—";
  }
  const dec = toDecimalSafe(value);
  if (!dec) {
    return pueFormatter.format(0);
  }
  const rounded = dec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return formatDecimalWithIntl(pueFormatter, rounded);
}

/**
 * Format DCiE percentage to 2 decimal places using Intl.NumberFormat.
 */
export function formatDcie(value: number | string | Decimal | null | undefined): string {
  if (value === null || value === undefined) {
    return "—";
  }
  const dec = toDecimalSafe(value);
  if (!dec) {
    return `${percentFormatter.format(0)}%`;
  }
  const rounded = dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return `${formatDecimalWithIntl(percentFormatter, rounded)}%`;
}

/**
 * Format percentage share to 2 decimal places using Intl.NumberFormat.
 */
export function formatSharePercent(value: number | string | Decimal | null | undefined): string {
  return formatDcie(value);
}

/**
 * Format signed Decimal difference for comparison delta chips.
 */
export function formatSignedDelta(
  value: number | string | Decimal,
  decimals: number,
  suffix = ""
): string {
  const dec = toDecimalSafe(value) ?? new Decimal(0);
  const rounded = dec.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const fmt = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    signDisplay: "always",
  });
  const text = fmt.format((rounded.isZero() ? "0" : rounded.toFixed()) as unknown as number);
  return suffix ? `${text}${suffix}` : text;
}

export function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return timestampFormatter.format(parsed);
}
