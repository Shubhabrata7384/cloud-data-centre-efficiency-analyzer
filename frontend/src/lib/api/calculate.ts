import { powerCalculationResponseSchema } from "../validation/responseSchemas";
import { type ApiRequestOptions, apiRequest, type ApiResponse } from "./client";
import type { PowerCalculationRequest, PowerCalculationResponse } from "./types";

export function postCalculate(
  payload: PowerCalculationRequest,
  options?: ApiRequestOptions
): Promise<ApiResponse<PowerCalculationResponse>> {
  return apiRequest({
    url: "/api/v1/calculate",
    method: "POST",
    body: payload,
    options,
    parseData: (raw) => powerCalculationResponseSchema.parse(raw),
  });
}
