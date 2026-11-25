import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "border-accent bg-accent text-accent-contrast hover:bg-accent-hover font-semibold shadow-xs",
  secondary:
    "border-border-strong bg-bg-surface text-text-primary hover:border-accent hover:bg-accent-subtle/60 hover:text-accent-hover",
  outline:
    "border-border-strong bg-bg-surface text-text-primary hover:bg-bg-muted hover:border-border-strong",
  danger: "border-status-error/50 bg-status-error/10 text-status-error hover:bg-status-error/15",
  ghost:
    "border-transparent bg-transparent text-text-secondary hover:bg-bg-muted hover:text-text-primary",
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "min-h-10 px-3 text-xs gap-1.5 rounded-ui",
  md: "min-h-10 px-4 text-sm gap-2 rounded-ui",
  lg: "min-h-11 px-5 text-sm gap-2 rounded-ui",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, type = "button", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center border font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  );
});
