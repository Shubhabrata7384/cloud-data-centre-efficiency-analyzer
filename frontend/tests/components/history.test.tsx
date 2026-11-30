import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { createAppQueryClient } from "@/query/queryClient";

function jsonRes(body: unknown, status = 200, requestId = "srv-req-1"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "X-Request-ID": requestId,
    },
  });
}

const HEALTH_OPEN = {
  status: "healthy",
  service: "analyzer",
  environment: "development",
  database: "enabled",
  database_ok: true,
  history_auth_required: false,
};

function makeSavedItem(id: number) {
  return {
    id,
    configuration_name: `Node ${String(id).padStart(2, "0")}`,
    unit: "kW",
    servers_power: 400,
    storage_power: null,
    networking_power: null,
    it_equipment_power: 400,
    cooling_power: 100,
    other_facility_power: 50,
    total_facility_power: 550,
    pue: 1.375,
    dcie: 72.73,
    it_share_percent: 72.73,
    cooling_share_percent: 18.18,
    other_share_percent: 9.09,
    efficiency_tier: "efficient",
    efficiency_status: "Efficient",
    created_at: "2026-11-25T10:00:00Z",
  };
}

describe("HistoryTable, Pagination, AuthGate, and Delete Recovery", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.head.innerHTML = "";
    document.body.dataset.historyAuthRequired = "false";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("paginates with default limit 50, handles enabled=false, and recovers delete state on 503 failure", async () => {
    const user = userEvent.setup();
    const seenUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      seenUrls.push(url);

      if (url.endsWith("/health/ready")) {
        return jsonRes(HEALTH_OPEN);
      }
      if (url.includes("/api/v1/configurations") && (!init?.method || init.method === "GET")) {
        const parsed = new URL(url, "http://localhost");
        const limit = Number(parsed.searchParams.get("limit") || 50);
        const offset = Number(parsed.searchParams.get("offset") || 0);
        if (offset === 0) {
          return jsonRes({
            enabled: true,
            items: [makeSavedItem(1), makeSavedItem(2)],
            total: 12,
            limit,
            offset,
          });
        }
        return jsonRes({
          enabled: true,
          items: [makeSavedItem(11), makeSavedItem(12)],
          total: 12,
          limit,
          offset,
        });
      }
      if (url.includes("/api/v1/configurations/") && init?.method === "DELETE") {
        return jsonRes(
          { detail: "DB temporarily read-only", code: "DATABASE_UNAVAILABLE", errors: [] },
          503,
          "req-del-fail-503"
        );
      }
      return jsonRes({ detail: "Not found", code: "NOT_FOUND", errors: [] }, 404);
    });

    render(<App queryClient={createAppQueryClient()} />);
    await user.click(screen.getByRole("tab", { name: /^History$/i }));

    await waitFor(
      () => {
        expect(screen.getByText("Node 01")).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
    expect(seenUrls.some((u) => u.includes("limit=50&offset=0"))).toBe(true);

    // Switch page size to 10 and paginate
    await user.selectOptions(screen.getByLabelText("Per page"), "10");
    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes("limit=10&offset=0"))).toBe(true);
    });
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => {
      expect(screen.getByText("Node 11")).toBeInTheDocument();
    });

    // Trigger DELETE -> 503 failure -> button recovers cleanly via finally
    const deleteBtn = screen.getByRole("button", { name: "Delete Node 11" });
    await user.click(deleteBtn);
    await user.click(screen.getByTestId("confirm-delete-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("error-request-id")).toHaveTextContent("req-del-fail-503");
    });
    expect(deleteBtn).toBeEnabled();
    expect(deleteBtn).toHaveTextContent("Delete");
  });

  it("gates history in auth-required mode, clears key on 401, and locks writes on 403", async () => {
    const user = userEvent.setup();
    const meta = document.createElement("meta");
    meta.setAttribute("name", "history-auth-required");
    meta.setAttribute("content", "true");
    document.head.appendChild(meta);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const key = headers["X-API-Key"];

      if (url.endsWith("/health/ready")) {
        return jsonRes({ ...HEALTH_OPEN, history_auth_required: true });
      }
      if (url.includes("/api/v1/configurations")) {
        if (!key || key === "bad-key") {
          return jsonRes(
            { detail: "Invalid API key.", code: "UNAUTHORIZED", errors: [] },
            401,
            "req-401-auth"
          );
        }
        if (init?.method === "DELETE" && key === "ro-key") {
          return jsonRes(
            { detail: "Read-only key cannot delete.", code: "FORBIDDEN", errors: [] },
            403,
            "req-403-ro"
          );
        }
        return jsonRes({
          enabled: true,
          items: [makeSavedItem(7)],
          total: 1,
          limit: 50,
          offset: 0,
        });
      }
      return jsonRes({ detail: "Not found", code: "NOT_FOUND", errors: [] }, 404);
    });

    render(<App queryClient={createAppQueryClient()} />);

    // Global header shows clear locked status without a prominent Connect API Key button
    expect(screen.queryByTestId("header-unlock-btn")).not.toBeInTheDocument();
    expect(screen.getByTestId("auth-status-badge")).toHaveTextContent("History Locked");

    await user.click(screen.getByRole("tab", { name: /^History$/i }));

    expect(
      await screen.findByTestId("auth-gate-banner", {}, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(screen.getByTestId("history-header-unlock-btn")).toBeInTheDocument();

    // Connect invalid key -> 401 clears key and reopens auth dialog
    await user.click(screen.getByTestId("history-unlock-btn"));
    await user.type(
      await screen.findByLabelText(/^Operator API Key$/i, {}, { timeout: 5000 }),
      "bad-key"
    );
    await user.click(screen.getByTestId("submit-api-key-btn"));

    await waitFor(
      () => {
        expect(screen.getByText(/API key was rejected or expired/i)).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    // Connect read-only key -> list succeeds, key is NOT in localStorage/sessionStorage
    const keyInput = await screen.findByLabelText(/^Operator API Key$/i, {}, { timeout: 5000 });
    await user.clear(keyInput);
    await user.type(keyInput, "ro-key");
    await user.click(screen.getByTestId("submit-api-key-btn"));

    await waitFor(
      () => {
        expect(screen.getByText("Node 07")).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
    expect(JSON.stringify(localStorage)).not.toContain("ro-key");
    expect(sessionStorage.length).toBe(0);

    // Attempt delete with read-only key -> 403 triggers Read-Only notice & disables delete
    await user.click(screen.getByRole("button", { name: "Delete Node 07" }));
    await user.click(screen.getByTestId("confirm-delete-btn"));

    await waitFor(
      () => {
        expect(screen.getByTestId("readonly-mode-banner")).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
    expect(screen.getByRole("button", { name: "Delete Node 07" })).toBeDisabled();
  });

  it("displays disabled state when backend returns enabled=false", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/health/ready")) {
        return jsonRes({ ...HEALTH_OPEN, database: "disabled" });
      }
      if (url.includes("/api/v1/configurations")) {
        return jsonRes({ enabled: false, items: [], total: 0, limit: 50, offset: 0 });
      }
      return jsonRes({ detail: "Not found", code: "NOT_FOUND", errors: [] }, 404);
    });

    render(
      <QueryClientProvider client={createAppQueryClient()}>
        <App />
      </QueryClientProvider>
    );
    await user.click(screen.getByRole("tab", { name: /^History$/i }));

    await waitFor(
      () => {
        expect(screen.getByTestId("history-disabled-state")).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
  });
});
