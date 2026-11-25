import type { ReactNode } from "react";

export interface PageIntroProps {
  title: string;
  description: string;
  statusMeta?: ReactNode;
}

export function PageIntro({ title, description, statusMeta }: PageIntroProps) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-border-subtle pb-4">
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl font-bold tracking-tight text-text-primary sm:text-[22px]">
          {title}
        </h1>
        <p className="max-w-3xl text-xs leading-relaxed text-text-secondary sm:text-sm">
          {description}
        </p>
      </div>
      {statusMeta ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
          {statusMeta}
        </div>
      ) : null}
    </div>
  );
}
