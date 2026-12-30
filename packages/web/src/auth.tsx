import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { Session, api, clearSession, getSession, saveSession } from "./api";

interface RegisterResult {
  verificationKey: string | null;
  verificationKeyHint: string;
}

interface AuthValue {
  session: Session | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, tenantName: string) => Promise<RegisterResult>;
  acceptInvite: (token: string, password: string) => Promise<void>;
  adoptSession: (session: Session) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => getSession());

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await api.login({ email, password });
    saveSession(result);
    setSession(result);
  }, []);

  const signUp = useCallback(async (email: string, password: string, tenantName: string) => {
    const result = await api.register({ email, password, tenantName });
    saveSession(result);
    setSession(result);
    return {
      verificationKey: result.verificationKey,
      verificationKeyHint: result.verificationKeyHint,
    };
  }, []);

  const signOut = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);

  const acceptInvite = useCallback(async (token: string, password: string) => {
    const result = await api.acceptInvitation({ token, password });
    saveSession(result);
    setSession(result);
  }, []);

  /** Stores tokens returned after a password change or reset. */
  const adoptSession = useCallback((next: Session) => {
    saveSession(next);
    setSession(next);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ session, signIn, signUp, acceptInvite, adoptSession, signOut }),
    [session, signIn, signUp, acceptInvite, adoptSession, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return value;
}
