import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import type { ApiResponse } from "@/lib/api/client";
import { postCompare } from "@/lib/api/compare";
import type { CompareConfigurationsRequest, CompareConfigurationsResponse } from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";

export function useCompare() {
  const { apiKey, handleUnauthorized, handleForbidden } = useAuth();

  return useMutation<
    ApiResponse<CompareConfigurationsResponse>,
    ApiError,
    CompareConfigurationsRequest
  >({
    mutationFn: (payload) =>
      postCompare(payload, {
        apiKey,
        onUnauthorized: handleUnauthorized,
        onForbidden: handleForbidden,
      }),
    retry: false,
  });
}
