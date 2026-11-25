export function SkipLink({ targetId = "main-content" }: { targetId?: string }) {
  return (
    <a
      href={`#${targetId}`}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-sm)] focus:bg-accent focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-contrast focus:shadow-lg"
    >
      Skip to main content
    </a>
  );
}
