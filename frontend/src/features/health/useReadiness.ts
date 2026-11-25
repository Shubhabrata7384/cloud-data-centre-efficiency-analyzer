import { useQuery } from "@tanstack/react-query";
import type { ApiResponse } from "@/lib/api/client";
import { fetchReadiness } from "@/lib/api/health";
import type { HealthResponse } from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import { HEALTH_POLL_INTERVAL_MS, queryKeys } from "@/query/queryClient";

export type ServiceReadinessState = "checking" | "operational" | "degraded" | "unavailable";

export function deriveServiceState(params: {
  isLoading: boolean;
  isError: boolean;
  data?: HealthResponse;
}): ServiceReadinessState {
  if (params.isLoading && !params.data && !params.isError) {
    return "checking";
  }
  if (params.isError || !params.data) {
    return "unavailable";
  }
  return params.data.status === "healthy" ? "operational" : "degraded";
}

export function useReadiness() {
  const query = useQuery<ApiResponse<HealthResponse>, ApiError>({
    queryKey: queryKeys.healthReady,
    queryFn: ({ signal }) => fetchReadiness(signal),
    refetchInterval: HEALTH_POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
    retry: false,
  });

  const health = query.data?.data;
  const readiness = deriveServiceState({
    isLoading: query.isLoading,
    isError: query.isError,
    data: health,
  });

  const requestId = query.data?.requestId ?? query.error?.requestId ?? null;

  return {
    ...query,
    health,
    readiness,
    requestId,
  };
}
