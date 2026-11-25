import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "./IconButton";
import type { ToastMessage, ToastTone } from "./Toast";

const TONE_STYLES: Record<ToastTone, { cls: string; Icon: typeof Info }> = {
  success: { cls: "alert-success", Icon: CheckCircle2 },
  error: { cls: "alert-error", Icon: AlertCircle },
  warning: { cls: "alert-warning", Icon: AlertTriangle },
  info: { cls: "alert-info", Icon: Info },
};

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const { cls, Icon } = TONE_STYLES[toast.tone];
        return (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            data-testid="toast-item"
            className="surface-elevated pointer-events-auto rounded-[var(--radius-control)] bg-bg-surface"
          >
            <div
              className={cn(
                "flex items-start gap-2.5 rounded-[var(--radius-control)] border px-3.5 py-3 transition-all duration-150",
                cls
              )}
            >
              <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                <p className="font-semibold text-text-primary">{toast.title}</p>
                {toast.description ? (
                  <p className="text-text-secondary">{toast.description}</p>
                ) : null}
                {toast.requestId ? (
                  <p className="font-mono text-[11px] text-text-muted">req: {toast.requestId}</p>
                ) : null}
              </div>
              <IconButton
                size="sm"
                variant="ghost"
                onClick={() => onDismiss(toast.id)}
                aria-label={`Dismiss ${toast.title}`}
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </IconButton>
            </div>
          </div>
        );
      })}
    </div>
  );
}
