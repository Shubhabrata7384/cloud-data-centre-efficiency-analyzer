import { AlertCircle, AlertTriangle, Check, Copy, KeyRound, RefreshCw, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import type { ApiFieldError } from "@/lib/api/types";
import { cn } from "@/lib/cn";
import { ApiError, getErrorPresentation } from "@/lib/errors";
import { Button } from "./Button";

export interface ErrorBannerProps {
  title?: string;
  error: ApiError | null;
  extraErrors?: ApiFieldError[];
  onRetry?: () => void;
  onUnlock?: () => void;
  onDismiss?: () => void;
  className?: string;
}

export function ErrorBanner({
  title,
  error,
  extraErrors,
  onRetry,
  onUnlock,
  onDismiss,
  className,
}: ErrorBannerProps) {
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState<number>(error?.retryAfterSeconds ?? 0);

  useEffect(() => {
    setCountdown(error?.retryAfterSeconds ?? 0);
  }, [error]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  if (!error) return null;

  const presentation = getErrorPresentation(error);
  const heading = title || presentation.title;
  const isWarning = presentation.severity === "warning";
  const Icon = isWarning ? AlertTriangle : AlertCircle;
  const visibleErrors = extraErrors ?? error.errors;

  const handleCopyRequestId = async () => {
    if (!error.requestId || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(error.requestId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in headless/unprivileged context
    }
  };

  return (
    <div
      role="alert"
      data-testid="error-banner"
      className={cn(
        "flex items-start gap-3 rounded-[var(--radius-control)] border px-4 py-3 text-sm transition-colors duration-150",
        isWarning ? "alert-warning" : "alert-error",
        className
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">
            {heading}{" "}
            <span className="font-mono text-xs opacity-90">
              {error.status > 0 ? `(HTTP ${error.status} · ${error.code})` : `(${error.code})`}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {error.status === 401 && onUnlock ? (
              <Button variant="primary" size="sm" onClick={onUnlock}>
                <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Sign In with API Key</span>
              </Button>
            ) : null}
            {onRetry ? (
              <Button
                variant="outline"
                size="sm"
                onClick={onRetry}
                disabled={error.status === 429 && countdown > 0}
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Retry</span>
              </Button>
            ) : null}
            {onDismiss ? (
              <Button variant="ghost" size="sm" onClick={onDismiss}>
                Dismiss
              </Button>
            ) : null}
          </div>
        </div>

        <p className="text-xs leading-relaxed text-text-primary">{error.detail}</p>

        {error.status === 429 ? (
          <div
            data-testid="rate-limit-countdown"
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-medium text-text-primary tabular-nums"
          >
            <Timer aria-hidden="true" className="h-3.5 w-3.5 text-status-warning" />
            <span>
              {countdown > 0
                ? `Retry cooldown: ${countdown}s remaining`
                : "Cooldown complete — you may retry now."}
            </span>
          </div>
        ) : null}

        {visibleErrors.length > 0 ? (
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-text-primary">
            {visibleErrors.map((item) => (
              <li key={`${item.field}-${item.message}`}>
                <code className="font-mono text-[11px]">{item.field}</code>: {item.message}
              </li>
            ))}
          </ul>
        ) : null}

        {error.requestId ? (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-text-secondary">
            <span>Request ID:</span>
            <code
              data-testid="error-request-id"
              className="rounded border border-border-subtle bg-bg-surface px-1.5 py-0.5 font-mono text-[11px] text-text-primary"
            >
              {error.requestId}
            </code>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleCopyRequestId()}
              aria-label={`Copy request ID ${error.requestId}`}
            >
              {copied ? (
                <>
                  <Check aria-hidden="true" className="h-3 w-3 text-status-success" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="h-3 w-3" />
                  <span>Copy ID</span>
                </>
              )}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
