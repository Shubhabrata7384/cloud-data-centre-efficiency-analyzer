import { ApiError, parseApiError } from "../errors";

export const MAX_CLIENT_BODY_BYTES = 60 * 1024; // Safety guard beneath backend 64 KiB limit
export const DEFAULT_TIMEOUT_MS = 15_000;

const VALID_REQUEST_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;

export interface ApiResponse<T> {
  data: T;
  requestId: string;
  status: number;
  location: string | null;
}

export interface ApiRequestOptions {
  apiKey?: string | null;
  signal?: AbortSignal;
  onUnauthorized?: () => void;
  onForbidden?: () => void;
}

export function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function assertAllowedEndpoint(url: string): void {
  if (!url.startsWith("/api/v1/") && !url.startsWith("/health")) {
    throw new Error(`Disallowed API endpoint '${url}'. Only /api/v1/* and /health* are permitted.`);
  }
}

export async function apiRequest<T>(params: {
  url: string;
  method: "GET" | "POST" | "DELETE";
  body?: unknown;
  options?: ApiRequestOptions;
  parseData: (raw: unknown) => T;
  allowStatus503Payload?: boolean;
}): Promise<ApiResponse<T>> {
  assertAllowedEndpoint(params.url);

  const clientReqId = createRequestId();
  let serializedBody: string | undefined;

  if (params.body !== undefined) {
    serializedBody = JSON.stringify(params.body);
    const bytes = utf8ByteLength(serializedBody);
    if (bytes > MAX_CLIENT_BODY_BYTES) {
      throw new ApiError({
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        detail: `Request payload (${bytes.toLocaleString("en-US")} bytes) exceeds client 60 KiB safety cap (server max 64 KiB).`,
        errors: [],
        requestId: clientReqId,
      });
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Request-ID": clientReqId,
  };
  if (serializedBody !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const key = params.options?.apiKey?.trim();
  if (key) {
    headers["X-API-Key"] = key;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, DEFAULT_TIMEOUT_MS);

  const externalSignal = params.options?.signal;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(params.url, {
      method: params.method,
      headers,
      body: serializedBody,
      signal: controller.signal,
    });

    const headerReqId = response.headers.get("X-Request-ID");
    const requestId =
      headerReqId && VALID_REQUEST_ID_RE.test(headerReqId) ? headerReqId : clientReqId;

    let rawJson: unknown = null;
    const contentType = response.headers.get("Content-Type") || "";
    if (contentType.includes("application/json")) {
      try {
        rawJson = await response.json();
      } catch {
        rawJson = null;
      }
    }

    if (!response.ok) {
      if (params.allowStatus503Payload && response.status === 503 && rawJson !== null) {
        try {
          return {
            data: params.parseData(rawJson),
            requestId,
            status: response.status,
            location: response.headers.get("Location"),
          };
        } catch {
          // Fall back to standard ApiError
        }
      }

      if (response.status === 401) {
        params.options?.onUnauthorized?.();
      } else if (response.status === 403) {
        params.options?.onForbidden?.();
      }

      throw parseApiError(response.status, rawJson, requestId, response.headers.get("Retry-After"));
    }

    return {
      data: params.parseData(rawJson),
      requestId,
      status: response.status,
      location: response.headers.get("Location"),
    };
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new ApiError({
        status: 408,
        code: "REQUEST_TIMEOUT",
        detail: "Request timed out while waiting for the backend server.",
        requestId: clientReqId,
      });
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      detail: err instanceof Error ? err.message : "Network connection failed.",
      requestId: clientReqId,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}
