import type { ApiErrorEnvelope, ApiFieldError } from "./api/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly errors: ApiFieldError[];
  readonly requestId: string;
  readonly retryAfterSeconds?: number;

  constructor(params: {
    status: number;
    code: string;
    detail: string;
    errors?: ApiFieldError[];
    requestId: string;
    retryAfterSeconds?: number;
  }) {
    super(params.detail);
    this.name = "ApiError";
    this.status = params.status;
    this.code = params.code;
    this.detail = params.detail;
    this.errors = params.errors ?? [];
    this.requestId = params.requestId;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

export function defaultDetailForStatus(status: number, retryAfterSeconds?: number): string {
  switch (status) {
    case 400:
      return "Malformed request rejected by the server.";
    case 401:
      return "Authentication required or invalid API key.";
    case 403:
      return "Read-only access: your API key lacks permission for write operations.";
    case 404:
      return "The requested configuration was not found.";
    case 413:
      return "Request payload is too large (maximum allowed size is 64 KiB).";
    case 422:
      return "Validation failed. Review the highlighted fields.";
    case 429:
      return retryAfterSeconds !== undefined
        ? `Rate limit exceeded. Retry available in ${retryAfterSeconds}s.`
        : "Rate limit exceeded. Please wait before retrying.";
    case 503:
      return "Service or persistence database is temporarily unavailable.";
    default:
      return status >= 500
        ? "An unexpected internal server error occurred. Reference the Request ID below."
        : `Request failed with HTTP status ${status}.`;
  }
}

export function defaultCodeForStatus(status: number): string {
  switch (status) {
    case 400:
      return "BAD_REQUEST";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 413:
      return "PAYLOAD_TOO_LARGE";
    case 422:
      return "VALIDATION_ERROR";
    case 429:
      return "RATE_LIMIT_EXCEEDED";
    case 503:
      return "SERVICE_UNAVAILABLE";
    default:
      return status >= 500 ? "INTERNAL_SERVER_ERROR" : "HTTP_ERROR";
  }
}

function isErrorEnvelope(raw: unknown): raw is Partial<ApiErrorEnvelope> {
  return typeof raw === "object" && raw !== null;
}

function normalizeFieldErrors(rawErrors: unknown): ApiFieldError[] {
  if (!Array.isArray(rawErrors)) return [];
  const result: ApiFieldError[] = [];
  for (const item of rawErrors) {
    if (typeof item === "object" && item !== null) {
      const rec = item as Record<string, unknown>;
      if (typeof rec.field === "string" && typeof rec.message === "string") {
        result.push({
          field: rec.field,
          message: rec.message,
        });
      }
    }
  }
  return result;
}

export function parseApiError(
  status: number,
  rawBody: unknown,
  requestId: string,
  retryAfterHeader?: string | null
): ApiError {
  const parsedRetry = retryAfterHeader ? Number(retryAfterHeader.trim()) : Number.NaN;
  const retryAfterSeconds =
    Number.isFinite(parsedRetry) && parsedRetry >= 0 ? Math.ceil(parsedRetry) : undefined;

  const env = isErrorEnvelope(rawBody) ? rawBody : null;
  const detailFromBody = typeof env?.detail === "string" && env.detail.trim() ? env.detail : null;
  const codeFromBody = typeof env?.code === "string" && env.code.trim() ? env.code : null;
  const errors = normalizeFieldErrors(env?.errors);

  // Never expose raw stack traces on 500 responses
  const safeDetail =
    status >= 500 && status !== 503
      ? defaultDetailForStatus(status)
      : detailFromBody || defaultDetailForStatus(status, retryAfterSeconds);

  return new ApiError({
    status,
    code: codeFromBody || defaultCodeForStatus(status),
    detail: safeDetail,
    errors,
    requestId,
    retryAfterSeconds,
  });
}

export function mapFieldErrors<TField extends string>(
  errors: readonly ApiFieldError[],
  knownFields: ReadonlySet<TField>
): {
  fieldErrors: Array<{ field: TField; message: string }>;
  unknownErrors: ApiFieldError[];
} {
  const fieldErrors: Array<{ field: TField; message: string }> = [];
  const unknownErrors: ApiFieldError[] = [];

  for (const err of errors) {
    if (knownFields.has(err.field as TField)) {
      fieldErrors.push({ field: err.field as TField, message: err.message });
    } else {
      unknownErrors.push(err);
    }
  }

  return { fieldErrors, unknownErrors };
}

export interface ErrorPresentation {
  title: string;
  severity: "warning" | "error" | "info";
}

export function getErrorPresentation(error: ApiError): ErrorPresentation {
  switch (error.status) {
    case 401:
      return { title: "Authentication Required", severity: "warning" };
    case 403:
      return { title: "Read-Only Access", severity: "warning" };
    case 413:
      return { title: "Request Too Large", severity: "error" };
    case 422:
      return { title: "Validation Error", severity: "error" };
    case 429:
      return { title: "Rate Limit Exceeded", severity: "warning" };
    case 503:
      return { title: "Service Degraded", severity: "warning" };
    default:
      return {
        title: error.status >= 500 ? "Internal Server Error" : "Request Failed",
        severity: "error",
      };
  }
}
