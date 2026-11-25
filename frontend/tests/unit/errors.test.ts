import { afterEach, describe, expect, it, vi } from "vitest";
import { postCalculate } from "@/lib/api/calculate";
import { MAX_CLIENT_BODY_BYTES, utf8ByteLength } from "@/lib/api/client";
import { fetchReadiness } from "@/lib/api/health";
import { ApiError, getErrorPresentation, mapFieldErrors, parseApiError } from "@/lib/errors";

describe("API Client & Error Envelope Mapping", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses backend unified error envelopes across all required HTTP statuses", () => {
    const e401 = parseApiError(401, { detail: "Auth required", code: "UNAUTHORIZED" }, "req-401");
    expect(e401).toBeInstanceOf(ApiError);
    expect(getErrorPresentation(e401).title).toBe("Authentication Required");

    const e403 = parseApiError(403, { detail: "Read only", code: "FORBIDDEN" }, "req-403");
    expect(getErrorPresentation(e403).title).toBe("Read-Only Access");

    const e413 = parseApiError(413, null, "req-413");
    expect(e413.code).toBe("PAYLOAD_TOO_LARGE");
    expect(getErrorPresentation(e413).title).toBe("Request Too Large");

    const e422 = parseApiError(
      422,
      {
        detail: "Validation failed",
        code: "VALIDATION_ERROR",
        errors: [
          { field: "total_facility_power", message: "Too low" },
          { field: "unexpected_field", message: "Unknown field issue" },
        ],
      },
      "req-422"
    );
    const mapped = mapFieldErrors(e422.errors, new Set(["total_facility_power"] as const));
    expect(mapped.fieldErrors).toEqual([{ field: "total_facility_power", message: "Too low" }]);
    expect(mapped.unknownErrors).toEqual([
      { field: "unexpected_field", message: "Unknown field issue" },
    ]);

    const e429 = parseApiError(429, null, "req-429", "12");
    expect(e429.retryAfterSeconds).toBe(12);
    expect(e429.detail).toContain("12s");
    expect(getErrorPresentation(e429).title).toBe("Rate Limit Exceeded");

    const e503 = parseApiError(
      503,
      { detail: "SQLite offline", code: "DATABASE_UNAVAILABLE" },
      "req-503"
    );
    expect(e503.code).toBe("DATABASE_UNAVAILABLE");
    expect(getErrorPresentation(e503).title).toBe("Service Degraded");

    const e500 = parseApiError(
      500,
      { detail: "Secret /etc/passwd traceback", code: "INTERNAL_SERVER_ERROR" },
      "req-500"
    );
    expect(e500.detail).not.toContain("/etc/passwd");
    expect(e500.requestId).toBe("req-500");
  });

  it("enforces client-side 60 KiB UTF-8 payload guard before calling fetch", async () => {
    expect(utf8ByteLength("⚡")).toBe(3);
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await expect(
      postCalculate({
        configuration_name: "X".repeat(MAX_CLIENT_BODY_BYTES + 100),
        unit: "kW",
        it_equipment_power: "500",
        cooling_power: "200",
        total_facility_power: "800",
      })
    ).rejects.toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("captures X-Request-ID, attaches X-API-Key, and triggers 401/403 hooks", async () => {
    const onUnauthorized = vi.fn();
    const onForbidden = vi.fn();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            configuration_name: "Demo",
            unit: "kW",
            servers_power: null,
            storage_power: null,
            networking_power: null,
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
            pue_explanation: "PUE 1.6",
            dcie_explanation: "DCiE 62.5%",
            ideal_pue_note: "Ideal 1.0",
            recommendations: [],
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "X-Request-ID": "srv-req-777",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "No auth", code: "UNAUTHORIZED", errors: [] }), {
          status: 401,
          headers: { "Content-Type": "application/json", "X-Request-ID": "srv-401" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Read only", code: "FORBIDDEN", errors: [] }), {
          status: 403,
          headers: { "Content-Type": "application/json", "X-Request-ID": "srv-403" },
        })
      );

    const ok = await postCalculate(
      { unit: "kW", it_equipment_power: "500", cooling_power: "200", total_facility_power: "800" },
      { apiKey: "secret-key", onUnauthorized, onForbidden }
    );
    expect(ok.requestId).toBe("srv-req-777");
    const sentHeaders = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(sentHeaders["X-API-Key"]).toBe("secret-key");

    await expect(
      postCalculate(
        {
          unit: "kW",
          it_equipment_power: "500",
          cooling_power: "200",
          total_facility_power: "800",
        },
        { apiKey: "bad", onUnauthorized, onForbidden }
      )
    ).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    await expect(
      postCalculate(
        {
          unit: "kW",
          it_equipment_power: "500",
          cooling_power: "200",
          total_facility_power: "800",
        },
        { apiKey: "ro", onUnauthorized, onForbidden }
      )
    ).rejects.toMatchObject({ status: 403 });
    expect(onForbidden).toHaveBeenCalledTimes(1);
  });

  it("parses 503 degraded probe payload from /health/ready", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "degraded",
          service: "analyzer",
          environment: "production",
          database: "error",
          database_ok: false,
          history_auth_required: true,
          detail: "SQLite readonly",
          code: "DATABASE_UNAVAILABLE",
          errors: [],
        }),
        {
          status: 503,
          headers: { "Content-Type": "application/json", "X-Request-ID": "probe-503" },
        }
      )
    );

    const res = await fetchReadiness();
    expect(res.status).toBe(503);
    expect(res.data.status).toBe("degraded");
    expect(res.requestId).toBe("probe-503");
  });
});
