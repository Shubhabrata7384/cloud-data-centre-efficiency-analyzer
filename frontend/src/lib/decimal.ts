import Decimal from "decimal.js";
import type { PowerUnit } from "./api/types";

Decimal.set({
  precision: 50,
  rounding: Decimal.ROUND_HALF_UP,
});

export { Decimal };

export const POWER_UNITS: readonly PowerUnit[] = ["kW", "MW", "W"] as const;

export const UNIT_MAX: Record<PowerUnit, string> = {
  W: "1e12",
  kW: "1e9",
  MW: "1e6",
};

export const UNIT_LABELS: Record<PowerUnit, string> = {
  W: "Watts (W)",
  kW: "Kilowatts (kW)",
  MW: "Megawatts (MW)",
};

export const UNIT_CEILING_LABELS: Record<PowerUnit, string> = {
  W: "1e12 W (1 TW)",
  kW: "1e9 kW (1 TW)",
  MW: "1e6 MW (1 TW)",
};

export const IT_BREAKDOWN_TOLERANCE = "0.0001";
export const MAX_DECIMAL_EXPONENT = 100;

const STRICT_DECIMAL_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export type DecimalParseResult =
  { ok: true; value: Decimal; trimmed: string } | { ok: false; reason: string };

export function isBlankInput(raw: unknown): boolean {
  return raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "");
}

/**
 * Parse a finite numeric string, number, or Decimal under 50-digit Decimal precision.
 */
export function parseStrictDecimal(raw: unknown, fieldLabel = "Power value"): DecimalParseResult {
  if (raw === null || raw === undefined) {
    return { ok: false, reason: `${fieldLabel} is required.` };
  }
  if (typeof raw === "boolean") {
    return { ok: false, reason: `${fieldLabel} must be a numeric value, not a boolean.` };
  }

  let candidate: string;
  if (raw instanceof Decimal) {
    if (!raw.isFinite()) {
      return {
        ok: false,
        reason: `${fieldLabel} must be finite (NaN and Infinity are not allowed).`,
      };
    }
    candidate = raw.toString();
  } else if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return {
        ok: false,
        reason: `${fieldLabel} must be finite (NaN and Infinity are not allowed).`,
      };
    }
    candidate = String(raw);
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, reason: `${fieldLabel} cannot be empty.` };
    }
    if (!STRICT_DECIMAL_RE.test(trimmed)) {
      return { ok: false, reason: `${fieldLabel} must be a valid finite decimal number.` };
    }
    candidate = trimmed;
  } else {
    return { ok: false, reason: `${fieldLabel} must be a valid finite decimal number.` };
  }

  try {
    const dec = new Decimal(candidate);
    if (!dec.isFinite()) {
      return {
        ok: false,
        reason: `${fieldLabel} must be finite (NaN and Infinity are not allowed).`,
      };
    }
    if (!dec.isZero() && Math.abs(dec.e) > MAX_DECIMAL_EXPONENT) {
      return {
        ok: false,
        reason: `${fieldLabel} magnitude exceeds supported numeric bounds.`,
      };
    }
    return { ok: true, value: dec, trimmed: candidate };
  } catch {
    return { ok: false, reason: `${fieldLabel} must be a valid finite decimal number.` };
  }
}

export function toDecimalSafe(raw: unknown): Decimal | null {
  const res = parseStrictDecimal(raw);
  return res.ok ? res.value : null;
}

export function validatePowerBound(
  value: Decimal | string | number,
  unit: PowerUnit,
  fieldLabel = "Power value"
): { ok: true; value: Decimal } | { ok: false; error: string } {
  const parsed = parseStrictDecimal(value, fieldLabel);
  if (!parsed.ok) {
    return { ok: false, error: parsed.reason };
  }
  const limit = new Decimal(UNIT_MAX[unit]);
  if (parsed.value.gt(limit)) {
    return {
      ok: false,
      error: `${fieldLabel} exceeds physical 1 TW ceiling (${UNIT_CEILING_LABELS[unit]}).`,
    };
  }
  return { ok: true, value: parsed.value };
}

export interface ItBreakdownInput {
  servers?: unknown;
  storage?: unknown;
  networking?: unknown;
  unit?: PowerUnit;
}

export type ResolveItPowerResult =
  | {
      ok: true;
      itPower: Decimal;
      serversPower: Decimal | undefined;
      storagePower: Decimal | undefined;
      networkingPower: Decimal | undefined;
    }
  | {
      ok: false;
      field: "it_equipment_power" | "servers_power" | "storage_power" | "networking_power";
      error: string;
    };

/**
 * Resolve exact IT power from direct input or optional subsystem breakdown without coercing omitted values to 0.
 */
export function resolveItPower(
  itPower: unknown,
  breakdown?: ItBreakdownInput
): ResolveItPowerResult {
  const unit: PowerUnit = breakdown?.unit ?? "kW";
  const entries = [
    { key: "servers_power" as const, label: "Servers power", raw: breakdown?.servers },
    { key: "storage_power" as const, label: "Storage power", raw: breakdown?.storage },
    { key: "networking_power" as const, label: "Networking power", raw: breakdown?.networking },
  ];

  const hasAnySubsystem = entries.some((item) => !isBlankInput(item.raw));

  if (!hasAnySubsystem) {
    if (isBlankInput(itPower)) {
      return {
        ok: false,
        field: "it_equipment_power",
        error: "Provide IT equipment power or at least one IT subsystem value.",
      };
    }
    const parsed = parseStrictDecimal(itPower, "IT equipment power");
    if (!parsed.ok) {
      return { ok: false, field: "it_equipment_power", error: parsed.reason };
    }
    if (parsed.value.lte(0)) {
      return {
        ok: false,
        field: "it_equipment_power",
        error: "IT equipment power must be greater than zero.",
      };
    }
    const bound = validatePowerBound(parsed.value, unit, "IT equipment power");
    if (!bound.ok) {
      return { ok: false, field: "it_equipment_power", error: bound.error };
    }
    return {
      ok: true,
      itPower: parsed.value,
      serversPower: undefined,
      storagePower: undefined,
      networkingPower: undefined,
    };
  }

  let serversDec: Decimal | undefined;
  let storageDec: Decimal | undefined;
  let networkingDec: Decimal | undefined;
  let sum = new Decimal(0);

  for (const entry of entries) {
    if (isBlankInput(entry.raw)) continue;
    const parsed = parseStrictDecimal(entry.raw, entry.label);
    if (!parsed.ok) {
      return { ok: false, field: entry.key, error: parsed.reason };
    }
    if (parsed.value.lt(0)) {
      return { ok: false, field: entry.key, error: `${entry.label} cannot be negative.` };
    }
    const bound = validatePowerBound(parsed.value, unit, entry.label);
    if (!bound.ok) {
      return { ok: false, field: entry.key, error: bound.error };
    }
    sum = sum.plus(parsed.value);
    if (entry.key === "servers_power") serversDec = parsed.value;
    if (entry.key === "storage_power") storageDec = parsed.value;
    if (entry.key === "networking_power") networkingDec = parsed.value;
  }

  if (sum.lte(0)) {
    return {
      ok: false,
      field: "servers_power",
      error:
        "Combined IT equipment power (servers + storage + networking) must be greater than zero.",
    };
  }

  const sumBound = validatePowerBound(sum, unit, "Combined IT equipment power");
  if (!sumBound.ok) {
    return { ok: false, field: "servers_power", error: sumBound.error };
  }

  if (!isBlankInput(itPower)) {
    const parsedDirect = parseStrictDecimal(itPower, "IT equipment power");
    if (!parsedDirect.ok) {
      return { ok: false, field: "it_equipment_power", error: parsedDirect.reason };
    }
    if (parsedDirect.value.lte(0)) {
      return {
        ok: false,
        field: "it_equipment_power",
        error: "IT equipment power must be greater than zero.",
      };
    }
    const directBound = validatePowerBound(parsedDirect.value, unit, "IT equipment power");
    if (!directBound.ok) {
      return { ok: false, field: "it_equipment_power", error: directBound.error };
    }
    const diff = parsedDirect.value.minus(sum).abs();
    if (diff.gt(new Decimal(IT_BREAKDOWN_TOLERANCE))) {
      return {
        ok: false,
        field: "it_equipment_power",
        error: `IT equipment power must equal servers + storage + networking within ${IT_BREAKDOWN_TOLERANCE} tolerance.`,
      };
    }
  }

  return {
    ok: true,
    itPower: sum,
    serversPower: serversDec,
    storagePower: storageDec,
    networkingPower: networkingDec,
  };
}

/**
 * Verify in exact 50-digit Decimal arithmetic that total facility power >= IT + cooling.
 */
export function assertTotalCoversLoad(
  total: Decimal | string | number,
  it: Decimal | string | number,
  cooling: Decimal | string | number,
  unit: PowerUnit = "kW"
): { ok: true; otherPower: Decimal } | { ok: false; error: string } {
  const totalRes = parseStrictDecimal(total, "Total facility power");
  if (!totalRes.ok) return { ok: false, error: totalRes.reason };

  const itRes = parseStrictDecimal(it, "IT equipment power");
  if (!itRes.ok) return { ok: false, error: itRes.reason };

  const coolingRes = parseStrictDecimal(cooling, "Cooling power");
  if (!coolingRes.ok) return { ok: false, error: coolingRes.reason };

  const required = itRes.value.plus(coolingRes.value);
  if (totalRes.value.lt(required)) {
    return {
      ok: false,
      error: `Total facility power (${formatFixedDecimal(totalRes.value)} ${unit}) must be greater than or equal to IT + Cooling (${formatFixedDecimal(required)} ${unit}).`,
    };
  }

  return {
    ok: true,
    otherPower: totalRes.value.minus(required),
  };
}

export function sumDecimals(values: ReadonlyArray<unknown>): Decimal {
  let acc = new Decimal(0);
  for (const item of values) {
    if (isBlankInput(item)) continue;
    const dec = toDecimalSafe(item);
    if (dec !== null) {
      acc = acc.plus(dec);
    }
  }
  return acc;
}

export function formatFixedDecimal(value: Decimal): string {
  if (value.isZero()) return "0";
  const fixed = value.toFixed();
  if (!fixed.includes(".")) return fixed;
  const trimmed = fixed.replace(/\.?0+$/, "");
  return trimmed === "-0" ? "0" : trimmed;
}
