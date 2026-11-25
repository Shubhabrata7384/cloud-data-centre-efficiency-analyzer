import { describe, expect, it } from "vitest";
import {
  assertTotalCoversLoad,
  Decimal,
  formatFixedDecimal,
  IT_BREAKDOWN_TOLERANCE,
  parseStrictDecimal,
  resolveItPower,
  sumDecimals,
  UNIT_MAX,
  validatePowerBound,
} from "@/lib/decimal";

describe("Decimal-First Validation & Precision Architecture", () => {
  it("configures decimal.js with precision=50 and ROUND_HALF_UP", () => {
    expect(Decimal.precision).toBe(50);
    expect(Decimal.rounding).toBe(Decimal.ROUND_HALF_UP);
    expect(new Decimal("2.5").toDecimalPlaces(0).toString()).toBe("3");
    expect(new Decimal("1.005").toDecimalPlaces(2).toString()).toBe("1.01");
  });

  it("defines exact 1 TW UNIT_MAX bounds and IT_BREAKDOWN_TOLERANCE", () => {
    expect(UNIT_MAX).toEqual({
      W: "1e12",
      kW: "1e9",
      MW: "1e6",
    });
    expect(IT_BREAKDOWN_TOLERANCE).toBe("0.0001");
  });

  it("rejects empty inputs, booleans, NaN, Infinity, and malformed strings", () => {
    for (const invalid of [
      "",
      "   ",
      null,
      undefined,
      true,
      false,
      NaN,
      "NaN",
      Infinity,
      -Infinity,
      "Infinity",
      "-Infinity",
      "0x10",
      "12.3.4",
      "1e101",
    ]) {
      expect(parseStrictDecimal(invalid).ok).toBe(false);
    }
  });

  it("enforces physical unit bounds via validatePowerBound", () => {
    expect(validatePowerBound("1000000000000", "W").ok).toBe(true);
    expect(validatePowerBound("1000000000001", "W").ok).toBe(false);
    expect(validatePowerBound("1000000000", "kW").ok).toBe(true);
    expect(validatePowerBound("1000000001", "kW").ok).toBe(false);
    expect(validatePowerBound("1000000", "MW").ok).toBe(true);
    expect(validatePowerBound("1000001", "MW").ok).toBe(false);
    expect(validatePowerBound("1e308", "W").ok).toBe(false);
  });

  it("passes R-15 critical precision check: 0.1 + 0.2 = 0.3", () => {
    const check = assertTotalCoversLoad("0.3", "0.1", "0.2", "MW");
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.otherPower.toString()).toBe("0");
    }

    const failCheck = assertTotalCoversLoad("0.29999999999999999", "0.1", "0.2", "MW");
    expect(failCheck.ok).toBe(false);
  });

  it("supports small MW values (0.00004 MW) and large+small aggregation (900 GW + 0.12 mW)", () => {
    const smallIt = resolveItPower("0.00004", { unit: "MW" });
    expect(smallIt.ok).toBe(true);
    if (smallIt.ok) {
      expect(formatFixedDecimal(smallIt.itPower)).toBe("0.00004");
    }

    const largeSmall = resolveItPower(undefined, {
      unit: "W",
      servers: "900000000000",
      storage: "0.00006",
      networking: "0.00006",
    });
    expect(largeSmall.ok).toBe(true);
    if (largeSmall.ok) {
      expect(formatFixedDecimal(largeSmall.itPower)).toBe("900000000000.00012");
    }

    expect(formatFixedDecimal(sumDecimals(["900000000000", "0.00006", "0.00006"]))).toBe(
      "900000000000.00012"
    );
  });

  it("preserves omitted IT breakdown fields without converting to zero and checks ±0.0001 tolerance", () => {
    const partial = resolveItPower(undefined, {
      unit: "kW",
      servers: "400",
      storage: undefined,
      networking: "",
    });
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.itPower.toString()).toBe("400");
      expect(partial.serversPower?.toString()).toBe("400");
      expect(partial.storagePower).toBeUndefined();
      expect(partial.networkingPower).toBeUndefined();
    }

    const withinTolerance = resolveItPower("500.0001", {
      unit: "kW",
      servers: "350",
      storage: "100",
      networking: "50",
    });
    expect(withinTolerance.ok).toBe(true);

    const outsideTolerance = resolveItPower("500.0002", {
      unit: "kW",
      servers: "350",
      storage: "100",
      networking: "50",
    });
    expect(outsideTolerance.ok).toBe(false);
  });
});
