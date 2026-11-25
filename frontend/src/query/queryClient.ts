import { QueryClient } from "@tanstack/react-query";
import { isApiError } from "../lib/errors";

export const HEALTH_POLL_INTERVAL_MS = 30_000;

export const ALLOWED_PAGE_SIZES = [10, 25, 50, 100, 200] as const;
export type PageSize = (typeof ALLOWED_PAGE_SIZES)[number];
export const DEFAULT_HISTORY_LIMIT: PageSize = 50;

export const queryKeys = {
  healthReady: ["health", "ready"] as const,
  configurationsAll: ["configurations"] as const,
  configurationsList: (limit: number, offset: number, sessionEpoch: number) =>
    ["configurations", "list", { limit, offset, sessionEpoch }] as const,
};

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  if (isApiError(error)) {
    if ([400, 401, 403, 404, 413, 422, 429].includes(error.status)) {
      return false;
    }
  }
  return true;
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        staleTime: 20_000,
        retry: shouldRetryQuery,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
