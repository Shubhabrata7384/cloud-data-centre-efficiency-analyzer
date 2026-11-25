import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import type { ApiResponse } from "@/lib/api/client";
import type { PowerCalculationRequest, PowerCalculationResponse } from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";

export function useCalculate() {
  const { apiKey, handleUnauthorized, handleForbidden } = useAuth();

  return useMutation<ApiResponse<PowerCalculationResponse>, ApiError, PowerCalculationRequest>({
    mutationFn: async (payload) => {
      const { postCalculate } = await import("@/lib/api/calculate");
      return postCalculate(payload, {
        apiKey,
        onUnauthorized: handleUnauthorized,
        onForbidden: handleForbidden,
      });
    },
    retry: false,
  });
}
