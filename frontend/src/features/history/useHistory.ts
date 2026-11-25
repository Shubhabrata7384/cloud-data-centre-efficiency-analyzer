import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import type { ApiResponse } from "@/lib/api/client";
import type {
  ConfigurationPageResponse,
  DeleteConfigurationResponse,
  NamedConfigurationInput,
  SavedConfigurationItem,
} from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import { queryKeys } from "@/query/queryClient";

export function useConfigurationsList(options: {
  limit: number;
  offset: number;
  enabled?: boolean;
}) {
  const { apiKey, sessionEpoch, handleUnauthorized, handleForbidden } = useAuth();

  return useQuery<ApiResponse<ConfigurationPageResponse>, ApiError>({
    queryKey: queryKeys.configurationsList(options.limit, options.offset, sessionEpoch),
    queryFn: async ({ signal }) => {
      const { listConfigurations } = await import("@/lib/api/configurations");
      return listConfigurations(
        { limit: options.limit, offset: options.offset },
        {
          apiKey,
          signal,
          onUnauthorized: handleUnauthorized,
          onForbidden: handleForbidden,
        }
      );
    },
    enabled: options.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });
}

export function useCreateConfiguration() {
  const queryClient = useQueryClient();
  const { apiKey, handleUnauthorized, handleForbidden } = useAuth();

  return useMutation<ApiResponse<SavedConfigurationItem>, ApiError, NamedConfigurationInput>({
    mutationFn: async (payload) => {
      const { createConfiguration } = await import("@/lib/api/configurations");
      return createConfiguration(payload, {
        apiKey,
        onUnauthorized: handleUnauthorized,
        onForbidden: handleForbidden,
      });
    },
    retry: false,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.configurationsAll });
    },
  });
}

export function useDeleteConfiguration() {
  const queryClient = useQueryClient();
  const { apiKey, handleUnauthorized, handleForbidden } = useAuth();

  return useMutation<ApiResponse<DeleteConfigurationResponse>, ApiError, number>({
    mutationFn: async (configId) => {
      const { deleteConfiguration } = await import("@/lib/api/configurations");
      return deleteConfiguration(configId, {
        apiKey,
        onUnauthorized: handleUnauthorized,
        onForbidden: handleForbidden,
      });
    },
    retry: false,
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.configurationsAll });
    },
  });
}
