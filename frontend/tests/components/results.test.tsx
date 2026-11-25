import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { EfficiencyBadge } from "@/features/results/EfficiencyBadge";
import { PueTierLadder } from "@/features/results/PueTierLadder";
import { ResultsPanel } from "@/features/results/ResultsPanel";
import type { PowerCalculationResponse } from "@/lib/api/types";
import { ApiError } from "@/lib/errors";
import { createAppQueryClient } from "@/query/queryClient";

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={createAppQueryClient()}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const SAMPLE_RESULT: PowerCalculationResponse = {
  configuration_name: "Reference Data Centre",
  unit: "kW",
  servers_power: 350,
  storage_power: 100,
  networking_power: 50,
  it_equipment_power: 500,
  cooling_power: 200,
  other_facility_power: 100,
  total_facility_power: 800,
  pue: 1.6,
  dcie: 62.5,
  it_share_percent: 62.5,
  cooling_share_percent: 25,
  other_share_percent: 12.5,
  efficiency_tier: "moderate",
  efficiency_status: "Moderate",
  pue_explanation: "A PUE of 1.60 means 1.60 kW per 1.00 kW IT.",
  dcie_explanation: "A DCiE of 62.5% means 62.5% drives IT equipment.",
  ideal_pue_note: "Ideal PUE is 1.00.",
  recommendations: [
    {
      category: "cooling",
      severity: "warning",
      title: "Optimize Chiller Setpoints",
      message: "Review cooling tower Delta-T.",
    },
  ],
};

describe("ResultsPanel, PueInsightCard, PueTierLadder, and Theme Initialization", () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    vi.restoreAllMocks();
  });

  it("renders empty state, loading skeleton, and 429 rate-limit countdown", async () => {
    const { rerender } = render(
      <Providers>
        <ResultsPanel result={null} requestId={null} isLoading={false} error={null} />
      </Providers>
    );
    expect(screen.getByTestId("results-empty-state")).toBeInTheDocument();
    expect(screen.queryByTestId("results-toolbar")).not.toBeInTheDocument();

    rerender(
      <Providers>
        <ResultsPanel result={null} requestId={null} isLoading={true} error={null} />
      </Providers>
    );
    expect(screen.getByText(/Computing Facility Telemetry/i)).toBeInTheDocument();

    const rateLimitError = new ApiError({
      status: 429,
      code: "RATE_LIMIT_EXCEEDED",
      detail: "Rate limit exceeded. Retry available in 15s.",
      requestId: "req-429-1",
      retryAfterSeconds: 15,
    });
    rerender(
      <Providers>
        <ResultsPanel result={null} requestId={null} isLoading={false} error={rateLimitError} />
      </Providers>
    );
    expect(await screen.findByTestId("rate-limit-countdown")).toHaveTextContent("15s remaining");
    expect(screen.getByTestId("error-request-id")).toHaveTextContent("req-429-1");
  });

  it("renders ResultsToolbar, KPI row, PueInsightCard with Decimal delta, PueTierLadder, and Chart.js donut", async () => {
    const user = userEvent.setup();
    const onSendToCompare = vi.fn();
    const onSaveHistory = vi.fn();

    render(
      <Providers>
        <ResultsPanel
          result={SAMPLE_RESULT}
          requestId="req-ok-12345678"
          isLoading={false}
          error={null}
          onSendToCompare={onSendToCompare}
          onSaveHistory={onSaveHistory}
        />
      </Providers>
    );

    expect(await screen.findByTestId("result-pue")).toHaveTextContent("1.6000");
    expect(screen.getByTestId("result-pue-ideal")).toHaveTextContent("Ideal: 1.0000");
    expect(screen.getByTestId("result-pue-delta")).toHaveTextContent("+0.6000 above ideal");
    expect(screen.getByTestId("result-dcie")).toHaveTextContent("62.50%");

    // Four KPI cards
    expect(screen.getByTestId("result-total-power")).toHaveTextContent("800 kW");
    expect(screen.getByTestId("result-it-power")).toHaveTextContent("500 kW");
    expect(screen.getByTestId("result-cooling-power")).toHaveTextContent("200 kW");
    expect(screen.getByTestId("result-other-power")).toHaveTextContent("100 kW");

    // Discrete five-tier ladder with exactly one active tier
    const ladder = screen.getByTestId("pue-tier-ladder");
    expect(ladder).toHaveTextContent("Ideal");
    expect(ladder).toHaveTextContent("Very Efficient");
    expect(ladder).toHaveTextContent("Efficient");
    expect(ladder).toHaveTextContent("Moderate");
    expect(ladder).toHaveTextContent("Inefficient");
    expect(ladder.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(screen.getByTestId("tier-ladder-moderate")).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("img", { name: "PUE Efficiency Gauge" })).not.toBeInTheDocument();

    // ResultsToolbar actions & metadata
    const toolbar = screen.getByTestId("results-toolbar");
    expect(toolbar).toHaveTextContent("Reference Data Centre");
    expect(screen.getByTestId("result-request-id")).toHaveTextContent("req: req-ok-12345");
    await user.click(screen.getByRole("button", { name: /Send to Compare/i }));
    await user.click(screen.getByRole("button", { name: /Save to History/i }));
    expect(onSendToCompare).toHaveBeenCalledTimes(1);
    expect(onSaveHistory).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId("pue-explanation")).toHaveTextContent("A PUE of 1.60");
    expect(screen.getByText("Optimize Chiller Setpoints")).toBeInTheDocument();
    expect(screen.getByTestId("share-donut-section")).toHaveTextContent("100.00%");

    await waitFor(() => {
      expect(
        screen.getByRole("img", { name: /Power share breakdown donut chart/i })
      ).toBeInTheDocument();
    });
  });

  it("highlights ideal baseline correctly on PueInsightCard and PueTierLadder", async () => {
    const idealResult: PowerCalculationResponse = {
      ...SAMPLE_RESULT,
      cooling_power: 0,
      other_facility_power: 0,
      total_facility_power: 500,
      pue: 1,
      dcie: 100,
      it_share_percent: 100,
      cooling_share_percent: 0,
      other_share_percent: 0,
      efficiency_tier: "ideal",
      efficiency_status: "Theoretical Ideal",
    };

    render(
      <Providers>
        <ResultsPanel
          result={idealResult}
          requestId={null}
          isLoading={false}
          saveDisabledReason="Connect an operator API key to save to history."
          error={null}
        />
      </Providers>
    );

    expect(await screen.findByTestId("result-pue-delta")).toHaveTextContent(
      "0.0000 at ideal baseline"
    );
    expect(screen.getByTestId("tier-ladder-ideal")).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /Save to History/i })).toBeDisabled();
  });

  it("applies distinct CSS classes for all five efficiency tiers and renders discrete ladder items", () => {
    const { container } = render(
      <>
        <EfficiencyBadge tier="ideal" status="Theoretical Ideal" />
        <EfficiencyBadge tier="very_efficient" status="Very Efficient" />
        <EfficiencyBadge tier="efficient" status="Efficient" />
        <EfficiencyBadge tier="moderate" status="Moderate" />
        <EfficiencyBadge tier="inefficient" status="Inefficient" />
        <PueTierLadder efficiencyTier="very_efficient" />
      </>
    );

    expect(container.querySelector(".tier-badge-ideal")).toBeInTheDocument();
    expect(container.querySelector(".tier-badge-very-efficient")).toBeInTheDocument();
    expect(container.querySelector(".tier-badge-efficient")).toBeInTheDocument();
    expect(container.querySelector(".tier-badge-moderate")).toBeInTheDocument();
    expect(container.querySelector(".tier-badge-inefficient")).toBeInTheDocument();
    expect(screen.getByTestId("tier-ladder-very_efficient")).toHaveAttribute(
      "aria-current",
      "true"
    );
  });

  it("defaults to light mode regardless of OS dark preference and persists only on explicit toggle", async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-color-scheme: dark"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("dca-theme")).toBeNull();

    await user.click(screen.getByTestId("theme-toggle-btn"));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("dca-theme")).toBe("dark");
  });
});
