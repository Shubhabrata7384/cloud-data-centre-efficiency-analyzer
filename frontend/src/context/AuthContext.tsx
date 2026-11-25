import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
import { queryKeys } from "@/query/queryClient";

export interface AuthContextValue {
  /** Strictly in-memory session API key (never written to localStorage, sessionStorage, or cookies). */
  apiKey: string | null;
  isUnlocked: boolean;
  isReadOnlyKey: boolean;
  authDialogOpen: boolean;
  authNotice: string | null;
  sessionEpoch: number;
  openAuthDialog: (notice?: string) => void;
  closeAuthDialog: () => void;
  setApiKeySession: (key: string) => void;
  clearApiKeySession: () => void;
  handleUnauthorized: () => void;
  handleForbidden: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [isReadOnlyKey, setIsReadOnlyKey] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  const openAuthDialog = useCallback((notice?: string) => {
    setAuthNotice(notice ?? null);
    setAuthDialogOpen(true);
  }, []);

  const closeAuthDialog = useCallback(() => {
    setAuthDialogOpen(false);
    setAuthNotice(null);
  }, []);

  const setApiKeySession = useCallback(
    (rawKey: string) => {
      const trimmed = rawKey.trim();
      if (!trimmed) return;
      setApiKey(trimmed);
      setIsReadOnlyKey(false);
      setAuthNotice(null);
      setAuthDialogOpen(false);
      setSessionEpoch((n) => n + 1);
      void queryClient.invalidateQueries({ queryKey: queryKeys.configurationsAll });
    },
    [queryClient]
  );

  const clearApiKeySession = useCallback(() => {
    setApiKey(null);
    setIsReadOnlyKey(false);
    setAuthNotice(null);
    setAuthDialogOpen(false);
    setSessionEpoch((n) => n + 1);
    queryClient.removeQueries({ queryKey: queryKeys.configurationsAll });
  }, [queryClient]);

  const handleUnauthorized = useCallback(() => {
    setApiKey(null);
    setIsReadOnlyKey(false);
    setSessionEpoch((n) => n + 1);
    setAuthNotice("API key was rejected or expired (HTTP 401). Enter a valid key to continue.");
    setAuthDialogOpen(true);
  }, []);

  const handleForbidden = useCallback(() => {
    setIsReadOnlyKey(true);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        apiKey,
        isUnlocked: Boolean(apiKey),
        isReadOnlyKey,
        authDialogOpen,
        authNotice,
        sessionEpoch,
        openAuthDialog,
        closeAuthDialog,
        setApiKeySession,
        clearApiKeySession,
        handleUnauthorized,
        handleForbidden,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
