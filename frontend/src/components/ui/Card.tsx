import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({
  children,
  className,
  ariaLive,
}: {
  children: ReactNode;
  className?: string;
  ariaLive?: "polite" | "assertive" | "off";
}) {
  return (
    <section
      aria-live={ariaLive}
      className={cn(
        "surface-card border border-border-subtle bg-bg-surface transition-colors",
        className
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("border-b border-border-subtle px-5 py-3.5", className)}>{children}</div>
  );
}

export function CardContent({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("p-5", className)}>{children}</div>;
}
