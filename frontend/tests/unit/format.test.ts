import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/decimal";
import {
  formatDcie,
  formatPower,
  formatPue,
  formatSharePercent,
  formatSignedDelta,
  formatTimestamp,
} from "@/lib/format";

describe("Intl.NumberFormat Metric Formatting", () => {
  it("formats power values up to 6 decimal places, trimmed", () => {
    expect(formatPower(500, "kW")).toBe("500 kW");
    expect(formatPower("0.00004", "MW")).toBe("0.00004 MW");
    expect(formatPower("1234.500000", "kW")).toBe("1,234.5 kW");
    expect(formatPower("0.1234567", "kW")).toBe("0.123457 kW");
    expect(formatPower(new Decimal("900000000000.00012"), "W")).toBe("900,000,000,000.00012 W");
    expect(formatPower(null)).toBe("—");
  });

  it("formats PUE strictly to 4 decimal places", () => {
    expect(formatPue(1.6)).toBe("1.6000");
    expect(formatPue(1)).toBe("1.0000");
    expect(formatPue(1.7391)).toBe("1.7391");
    expect(formatPue("1.004")).toBe("1.0040");
    expect(formatPue(null)).toBe("—");
  });

  it("formats DCiE and percentage shares to 2 decimal places", () => {
    expect(formatDcie(62.5)).toBe("62.50%");
    expect(formatDcie(33.33)).toBe("33.33%");
    expect(formatSharePercent(25)).toBe("25.00%");
    expect(formatSharePercent(9.09)).toBe("9.09%");
    expect(formatDcie(undefined)).toBe("—");
  });

  it("formats signed deltas and ISO timestamps cleanly", () => {
    expect(formatSignedDelta("0.35", 4)).toBe("+0.3500");
    expect(formatSignedDelta("-2.5", 2, "%")).toBe("-2.50%");
    expect(formatTimestamp("2026-11-25T10:00:00Z")).toContain("2026");
    expect(formatTimestamp("not-a-date")).toBe("not-a-date");
  });
});
