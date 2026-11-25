import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import type { ApiResponse } from "@/lib/api/client";
import type { NamedConfigurationInput, SavedConfigurationItem } from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import { queryKeys } from "@/query/queryClient";

export function useSaveConfiguration() {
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
