import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  numeric?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { id, label, hint, error, numeric = false, className, ...props },
  ref
) {
  const hintId = id && hint ? `${id}-hint` : undefined;
  const errorId = id && error ? `${id}-error` : undefined;
  const describedBy = [errorId, !error ? hintId : undefined].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      {label && id ? (
        <label htmlFor={id} className="block text-xs font-medium text-text-primary">
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "h-10 w-full rounded-ui border bg-bg-surface px-3 text-sm text-text-primary placeholder:text-text-muted transition-colors focus-visible:border-focus-ring disabled:cursor-not-allowed disabled:bg-bg-muted disabled:opacity-70",
          error ? "border-status-error" : "border-border-strong hover:border-text-muted",
          numeric && "tabular-nums",
          className
        )}
        {...props}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-status-error">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[11px] text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
