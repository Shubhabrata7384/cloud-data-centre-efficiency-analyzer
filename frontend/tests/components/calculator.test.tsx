import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CalculatorForm } from "@/features/calculator/CalculatorForm";
import { ResultsPanel } from "@/features/results/ResultsPanel";
import { ApiError } from "@/lib/errors";

describe("CalculatorForm & Validation Workflows", () => {
  it("submits R-15 precision values (0.1 + 0.2 = 0.3 MW) as trimmed numeric strings", async () => {
    const user = userEvent.setup();
    const onCalculate = vi.fn();

    render(
      <CalculatorForm
        serverError={null}
        isCalculating={false}
        onCalculate={onCalculate}
        onClearResults={vi.fn()}
      />
    );

    await user.selectOptions(screen.getByLabelText("Power Unit"), "MW");
    await user.clear(screen.getByLabelText(/Servers/i));
    await user.clear(screen.getByLabelText(/Storage/i));
    await user.clear(screen.getByLabelText(/Networking/i));

    const itInput = screen.getByLabelText(/IT Equipment Power/i);
    await user.clear(itInput);
    await user.type(itInput, "0.1");

    const coolingInput = screen.getByLabelText(/Cooling Power/i);
    await user.clear(coolingInput);
    await user.type(coolingInput, "0.2");

    const totalInput = screen.getByLabelText(/Total Facility Power/i);
    await user.clear(totalInput);
    await user.type(totalInput, "0.3");

    expect(screen.getByLabelText(/Other Facility Power/i)).toHaveValue("0 MW");

    await user.click(screen.getByRole("button", { name: /Calculate Efficiency/i }));

    await waitFor(() => {
      expect(onCalculate).toHaveBeenCalledTimes(1);
    });

    const payload = onCalculate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.unit).toBe("MW");
    expect(payload.it_equipment_power).toBe("0.1");
    expect(payload.cooling_power).toBe("0.2");
    expect(payload.total_facility_power).toBe("0.3");
    expect("servers_power" in payload).toBe(false);
    expect("storage_power" in payload).toBe(false);
    expect("networking_power" in payload).toBe(false);
  });

  it("omits blank IT breakdown subsystems without converting them to zero", async () => {
    const user = userEvent.setup();
    const onCalculate = vi.fn();

    render(
      <CalculatorForm
        serverError={null}
        isCalculating={false}
        onCalculate={onCalculate}
        onClearResults={vi.fn()}
      />
    );

    await user.clear(screen.getByLabelText(/Storage/i));
    await user.clear(screen.getByLabelText(/Networking/i));
    await user.click(screen.getByRole("button", { name: /Calculate Efficiency/i }));

    await waitFor(() => {
      expect(onCalculate).toHaveBeenCalledTimes(1);
    });

    const payload = onCalculate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.servers_power).toBe("350");
    expect("storage_power" in payload).toBe(false);
    expect("networking_power" in payload).toBe(false);
  });

  it("does not duplicate result actions (Send to Compare / Save to History) inside the input form", () => {
    render(
      <CalculatorForm
        serverError={null}
        isCalculating={false}
        onCalculate={vi.fn()}
        onClearResults={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: /Send to Compare/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save to History/i })).not.toBeInTheDocument();
  });

  it("shows validation messages when total < IT + cooling or physical limit exceeded", async () => {
    const user = userEvent.setup();
    const onCalculate = vi.fn();

    render(
      <CalculatorForm
        serverError={null}
        isCalculating={false}
        onCalculate={onCalculate}
        onClearResults={vi.fn()}
      />
    );

    const totalInput = screen.getByLabelText(/Total Facility Power/i);
    await user.clear(totalInput);
    await user.type(totalInput, "600");

    await user.click(screen.getByRole("button", { name: /Calculate Efficiency/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Total facility power .* must be greater than or equal to IT \+ Cooling/i)
      ).toBeInTheDocument();
    });
    expect(onCalculate).not.toHaveBeenCalled();
  });

  it("maps 422 field errors inline and surfaces unknown validation errors in ErrorBanner", async () => {
    const serverErr = new ApiError({
      status: 422,
      code: "VALIDATION_ERROR",
      detail: "Validation failed",
      requestId: "req-422-calc",
      errors: [
        { field: "total_facility_power", message: "Backend rejected total." },
        { field: "unknown_backend_field", message: "Unknown constraint failed." },
      ],
    });

    render(
      <>
        <CalculatorForm
          serverError={serverErr}
          isCalculating={false}
          onCalculate={vi.fn()}
          onClearResults={vi.fn()}
        />
        <ResultsPanel result={null} requestId={null} isLoading={false} error={serverErr} />
      </>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Backend rejected total\./i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Unknown constraint failed\./i)).toBeInTheDocument();
      expect(screen.getByTestId("error-request-id")).toHaveTextContent("req-422-calc");
    });
  });
});
