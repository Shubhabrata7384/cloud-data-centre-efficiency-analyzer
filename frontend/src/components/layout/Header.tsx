import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { HealthBadge } from "@/features/health/HealthBadge";
import type { ServiceReadinessState } from "@/features/health/useReadiness";
import type { HealthResponse } from "@/lib/api/types";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";

export interface HeaderProps {
  readiness: ServiceReadinessState;
  health?: HealthResponse;
  historyAuthRequired: boolean;
}

export function Header({ readiness, health, historyAuthRequired }: HeaderProps) {
  const { isUnlocked, isReadOnlyKey, openAuthDialog, clearApiKeySession } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark />
          <span className="truncate text-sm font-semibold tracking-tight text-text-primary sm:text-[15px]">
            Data Centre Efficiency Analyzer
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <HealthBadge readiness={readiness} health={health} />

          {historyAuthRequired ? (
            isUnlocked ? (
              <div className="inline-flex items-center gap-1.5">
                <Badge data-testid="auth-status-badge" tone={isReadOnlyKey ? "warning" : "success"}>
                  <ShieldCheck aria-hidden="true" className="h-3 w-3" />
                  <span>{isReadOnlyKey ? "Read-Only Key" : "Session Unlocked"}</span>
                </Badge>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearApiKeySession}
                  aria-label="Lock session and clear API key"
                >
                  <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Lock</span>
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                data-testid="header-unlock-btn"
                onClick={() => openAuthDialog()}
              >
                <KeyRound aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
                <span>Connect API Key</span>
              </Button>
            )
          ) : (
            <Badge data-testid="auth-status-badge" tone="neutral">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-status-success" />
              <span>History Open</span>
            </Badge>
          )}

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
