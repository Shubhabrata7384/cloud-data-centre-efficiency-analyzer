import { type KeyboardEvent, type ReactNode, useRef } from "react";
import { cn } from "@/lib/cn";

export interface TabDefinition<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export interface TabBarProps<T extends string> {
  idPrefix: string;
  value: T;
  onChange: (value: T) => void;
  tabs: ReadonlyArray<TabDefinition<T>>;
  ariaLabel: string;
  className?: string;
}

export function TabBar<T extends string>({
  idPrefix,
  value,
  onChange,
  tabs,
  ariaLabel,
  className,
}: TabBarProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIdx = 0;
    else if (event.key === "End") nextIdx = tabs.length - 1;

    if (nextIdx !== null) {
      event.preventDefault();
      const target = tabs[nextIdx];
      if (target) {
        onChange(target.value);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-ui border border-border-subtle bg-bg-muted p-1",
        className
      )}
    >
      {tabs.map((tab, idx) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            id={`${idPrefix}-tab-${tab.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${tab.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "inline-flex min-h-9.5 shrink-0 items-center gap-2 rounded-[8px] border px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer",
              selected
                ? "border-accent/25 bg-accent-subtle text-accent-hover shadow-2xs"
                : "border-transparent bg-transparent text-text-secondary hover:bg-bg-surface/75 hover:text-text-primary"
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel<T extends string>({
  idPrefix,
  value,
  children,
  className,
}: {
  idPrefix: string;
  value: T;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      id={`${idPrefix}-panel-${value}`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-${value}`}
      className={className}
    >
      {children}
    </div>
  );
}
