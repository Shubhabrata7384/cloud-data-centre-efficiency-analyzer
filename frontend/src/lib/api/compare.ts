import { compareConfigurationsResponseSchema } from "../validation/responseSchemas";
import { type ApiRequestOptions, apiRequest, type ApiResponse } from "./client";
import type { CompareConfigurationsRequest, CompareConfigurationsResponse } from "./types";

export function postCompare(
  payload: CompareConfigurationsRequest,
  options?: ApiRequestOptions
): Promise<ApiResponse<CompareConfigurationsResponse>> {
  return apiRequest({
    url: "/api/v1/compare",
    method: "POST",
    body: payload,
    options,
    parseData: (raw) => compareConfigurationsResponseSchema.parse(raw),
  });
}
