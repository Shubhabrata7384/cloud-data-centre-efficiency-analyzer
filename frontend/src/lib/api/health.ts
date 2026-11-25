import { apiRequest, type ApiResponse } from "./client";
import type { HealthResponse, LivenessResponse } from "./types";

function parseHealthResponse(raw: unknown): HealthResponse {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Invalid health payload.");
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.status !== "string" ||
    typeof obj.service !== "string" ||
    typeof obj.environment !== "string" ||
    typeof obj.database !== "string" ||
    typeof obj.database_ok !== "boolean"
  ) {
    throw new Error("Malformed health response fields.");
  }
  return {
    status: obj.status,
    service: obj.service,
    environment: obj.environment,
    database: obj.database,
    database_ok: obj.database_ok,
    history_auth_required: obj.history_auth_required === true,
    detail: typeof obj.detail === "string" ? obj.detail : undefined,
    code: typeof obj.code === "string" ? obj.code : undefined,
  };
}

function parseLivenessResponse(raw: unknown): LivenessResponse {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Invalid liveness payload.");
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.status !== "string" ||
    typeof obj.service !== "string" ||
    typeof obj.environment !== "string"
  ) {
    throw new Error("Malformed liveness response fields.");
  }
  return {
    status: obj.status,
    service: obj.service,
    environment: obj.environment,
  };
}

export function fetchReadiness(signal?: AbortSignal): Promise<ApiResponse<HealthResponse>> {
  return apiRequest({
    url: "/health/ready",
    method: "GET",
    options: { signal },
    allowStatus503Payload: true,
    parseData: parseHealthResponse,
  });
}

export function fetchLiveness(signal?: AbortSignal): Promise<ApiResponse<LivenessResponse>> {
  return apiRequest({
    url: "/health/live",
    method: "GET",
    options: { signal },
    parseData: parseLivenessResponse,
  });
}
