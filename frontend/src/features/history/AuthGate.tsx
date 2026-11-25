import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { type OperatorApiKeyValues, operatorApiKeySchema } from "@/lib/validation/schemas";

export function AuthGateBanner() {
  const { openAuthDialog } = useAuth();

  return (
    <div
      role="status"
      data-testid="auth-gate-banner"
      className="alert-info flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-control)] border p-4 text-xs"
    >
      <div className="flex max-w-2xl items-start gap-3">
        <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1">
          <p className="font-semibold text-text-primary">
            Read-Only Mode · API Key Required for Configuration History
          </p>
          <p className="leading-relaxed text-text-secondary">
            History access and persistence mutations are protected by backend API-key
            authentication. Calculations and comparisons remain available unless compute
            authentication is required. Connect an operator API key in volatile session memory to
            inspect or manage saved history.
          </p>
        </div>
      </div>
      <Button
        variant="primary"
        size="sm"
        data-testid="history-unlock-btn"
        onClick={() => openAuthDialog()}
      >
        <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
        <span>Connect API Key</span>
      </Button>
    </div>
  );
}

export function AuthDialog() {
  const {
    authDialogOpen,
    authNotice,
    isUnlocked,
    closeAuthDialog,
    setApiKeySession,
    clearApiKeySession,
  } = useAuth();
  const [showKey, setShowKey] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<OperatorApiKeyValues>({
    resolver: zodResolver(operatorApiKeySchema),
    defaultValues: { apiKey: "" },
  });

  useEffect(() => {
    if (!authDialogOpen) {
      reset({ apiKey: "" });
      setShowKey(false);
    }
  }, [authDialogOpen, reset]);

  const onSubmit = handleSubmit((values) => {
    setApiKeySession(values.apiKey);
    reset({ apiKey: "" });
    setShowKey(false);
  });

  return (
    <Dialog
      open={authDialogOpen}
      onClose={closeAuthDialog}
      title="Connect Operator API Key"
      description="Provide an API key sent via X-API-Key for authenticated configuration history operations."
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {authNotice ? (
          <div
            role="alert"
            className="alert-warning rounded-[var(--radius-control)] border p-3 text-xs"
          >
            {authNotice}
          </div>
        ) : null}

        <div className="alert-info flex items-start gap-2.5 rounded-[var(--radius-control)] border p-3 text-xs">
          <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-text-primary">
            Keys are held strictly in volatile React memory and never persisted to{" "}
            <code className="font-mono">localStorage</code>,{" "}
            <code className="font-mono">sessionStorage</code>, cookies, URLs, or logs. Refreshing
            the page clears the session key automatically.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="operator-api-key-input"
            className="block text-xs font-medium text-text-primary"
          >
            Operator API Key
          </label>
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <Input
                id="operator-api-key-input"
                type={showKey ? "text" : "password"}
                autoComplete="off"
                placeholder="Enter X-API-Key token"
                error={errors.apiKey?.message}
                {...register("apiKey")}
              />
            </div>
            <IconButton
              size="md"
              variant="secondary"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? "Hide API key" : "Show API key"}
            >
              {showKey ? (
                <EyeOff aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Eye aria-hidden="true" className="h-4 w-4" />
              )}
            </IconButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {isUnlocked ? (
            <Button type="button" variant="danger" onClick={clearApiKeySession}>
              Clear Session Key
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={closeAuthDialog}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" data-testid="submit-api-key-btn">
            <KeyRound aria-hidden="true" className="h-4 w-4" />
            <span>Connect Key</span>
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
