import { lazy, type ReactNode, Suspense } from "react";
import type { ServiceReadinessState } from "@/features/health/useReadiness";
import type { HealthResponse } from "@/lib/api/types";
import type { ApiError } from "@/lib/errors";
import { Header } from "./Header";
import { SkipLink } from "./SkipLink";

const LazyServiceHealthBanner = lazy(() =>
  import("@/features/health/ServiceHealthBanner").then((m) => ({
    default: m.ServiceHealthBanner,
  }))
);

export interface AppShellProps {
  appName: string;
  appVersion: string;
  readiness: ServiceReadinessState;
  health?: HealthResponse;
  healthError: ApiError | null;
  healthRequestId: string | null;
  healthFetching: boolean;
  onRetryHealth: () => void;
  historyAuthRequired: boolean;
  navigation?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  appName,
  appVersion,
  readiness,
  health,
  healthError,
  healthRequestId,
  healthFetching,
  onRetryHealth,
  historyAuthRequired,
  navigation,
  children,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-bg-canvas text-text-primary">
      <SkipLink targetId="main-content" />

      <Header readiness={readiness} health={health} historyAuthRequired={historyAuthRequired} />

      {navigation ? (
        <nav
          aria-label="Dashboard sections"
          className="border-b border-border-subtle bg-bg-surface"
        >
          <div className="mx-auto w-full max-w-[1360px] px-4 py-2 sm:px-6">{navigation}</div>
        </nav>
      ) : null}

      {readiness === "degraded" || readiness === "unavailable" ? (
        <Suspense fallback={null}>
          <LazyServiceHealthBanner
            readiness={readiness}
            health={health}
            error={healthError}
            requestId={healthRequestId}
            isFetching={healthFetching}
            onRetry={onRetryHealth}
          />
        </Suspense>
      ) : null}

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-5 sm:px-6"
      >
        {children}
      </main>

      <footer className="border-t border-border-subtle bg-bg-surface py-3 text-center text-xs text-text-muted">
        <span>
          {appName} · v{appVersion} · Decimal-First Engine (Precision 50)
        </span>
      </footer>
    </div>
  );
}
