import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ComparisonPanel } from "@/features/comparison/ComparisonPanel";
import type { CompareConfigurationsResponse, PowerCalculationResponse } from "@/lib/api/types";
import { createAppQueryClient } from "@/query/queryClient";

const BASE_ROW: PowerCalculationResponse = {
  configuration_name: "Alpha Facility",
  unit: "kW",
  servers_power: null,
  storage_power: null,
  networking_power: null,
  it_equipment_power: 500,
  cooling_power: 250,
  other_facility_power: 150,
  total_facility_power: 900,
  pue: 1.8,
  dcie: 55.56,
  it_share_percent: 55.56,
  cooling_share_percent: 27.78,
  other_share_percent: 16.66,
  efficiency_tier: "moderate",
  efficiency_status: "Moderate",
  pue_explanation: "PUE 1.80",
  dcie_explanation: "DCiE 55.6%",
  ideal_pue_note: "Ideal 1.00",
  recommendations: [],
};

describe("ComparisonPanel & Tie Handling", () => {
  it("renders winner badge and delta chips for distinct efficiencies", async () => {
    const comparison: CompareConfigurationsResponse = {
      unit: "kW",
      results: [
        { ...BASE_ROW, configuration_name: "Alpha Facility", pue: 1.8, dcie: 55.56 },
        {
          ...BASE_ROW,
          configuration_name: "Beta Optimized",
          cooling_power: 100,
          other_facility_power: 50,
          total_facility_power: 650,
          pue: 1.3,
          dcie: 76.92,
          efficiency_tier: "efficient",
          efficiency_status: "Efficient",
        },
      ],
      best_configuration: "Beta Optimized",
      worst_configuration: "Alpha Facility",
      best_pue: 1.3,
      worst_pue: 1.8,
      best_dcie: 76.92,
      worst_dcie: 55.56,
      pue_spread: 0.5,
      dcie_spread: 21.36,
      equal_it_load: true,
      facility_power_difference: 250,
      is_tie: false,
      chart_data: {
        labels: ["Alpha Facility", "Beta Optimized"],
        pue_values: [1.8, 1.3],
        dcie_values: [55.56, 76.92],
        it_power_values: [500, 500],
        cooling_power_values: [250, 100],
        other_power_values: [150, 50],
      },
      recommendations: [],
    };

    render(
      <QueryClientProvider client={createAppQueryClient()}>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <ComparisonPanel
                savedItems={[]}
                historyAccessible={false}
                externalSlotUpdate={null}
                comparison={comparison}
                isComparing={false}
                error={null}
                requestId="req-cmp-win"
                onRunCompare={vi.fn()}
              />
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(screen.getByTestId("winner-badge")).toHaveTextContent("Winner: Beta Optimized");
    expect(screen.getByTestId("delta-chips")).toHaveTextContent("0.5000");
    expect(screen.getByTestId("delta-chips")).toHaveTextContent("+21.36%");
    expect(screen.getByTestId("delta-chips")).toHaveTextContent("250 kW");
    expect(screen.queryByTestId("tie-badge")).not.toBeInTheDocument();
  });

  it("renders explicit TieBadge and tie summary when is_tie=true without A-vs-A labels", () => {
    const tieComparison: CompareConfigurationsResponse = {
      unit: "kW",
      results: [
        { ...BASE_ROW, configuration_name: "Configuration A" },
        { ...BASE_ROW, configuration_name: "Configuration B" },
      ],
      best_configuration: "Configuration A",
      worst_configuration: "Configuration A",
      best_pue: 1.8,
      worst_pue: 1.8,
      best_dcie: 55.56,
      worst_dcie: 55.56,
      pue_spread: 0,
      dcie_spread: 0,
      equal_it_load: true,
      facility_power_difference: 0,
      is_tie: true,
      chart_data: {
        labels: ["Configuration A", "Configuration B"],
        pue_values: [1.8, 1.8],
        dcie_values: [55.56, 55.56],
        it_power_values: [500, 500],
        cooling_power_values: [250, 250],
        other_power_values: [150, 150],
      },
      recommendations: [],
    };

    render(
      <QueryClientProvider client={createAppQueryClient()}>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <ComparisonPanel
                savedItems={[]}
                historyAccessible={false}
                externalSlotUpdate={null}
                comparison={tieComparison}
                isComparing={false}
                error={null}
                requestId="req-cmp-tie"
                onRunCompare={vi.fn()}
              />
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(screen.getByTestId("tie-badge")).toHaveTextContent("Identical Efficiency (Tie)");
    expect(screen.getByTestId("tie-delta-summary")).toHaveTextContent("1.8000");
    expect(screen.queryByTestId("winner-badge")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Configuration A vs Configuration A");
  });

  it("rejects duplicate configuration names before calling API", async () => {
    const user = userEvent.setup();
    const onRunCompare = vi.fn();

    render(
      <QueryClientProvider client={createAppQueryClient()}>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <ComparisonPanel
                savedItems={[]}
                historyAccessible={false}
                externalSlotUpdate={null}
                comparison={null}
                isComparing={false}
                error={null}
                requestId={null}
                onRunCompare={onRunCompare}
              />
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    const nameB = document.getElementById("compare-B-name") as HTMLInputElement;
    await user.clear(nameB);
    await user.type(nameB, "Configuration A: Traditional Facility");
    await user.click(screen.getByRole("button", { name: /Compare Configurations/i }));

    await waitFor(() => {
      expect(screen.getByText(/Duplicate configuration name/i)).toBeInTheDocument();
    });
    expect(onRunCompare).not.toHaveBeenCalled();
  });
});
