import { App as AntApp } from "antd";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchUser, updatePreferences, type User } from "./api";

export const SESSION_EMAIL_KEY = "dw.session.email";
export const DEFAULT_SESSION_EMAIL = "loren.brown@realfakedomain.com";

export interface Session {
  email: string | null;
  user: User | null;
  loading: boolean;
  login: (_typedEmail?: string) => void;
  logout: () => void;
  setDarkMode: (darkMode: boolean) => Promise<void>;
  setDevMode: (devMode: boolean) => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { message } = AntApp.useApp();
  const [email, setEmail] = useState<string | null>(() => localStorage.getItem(SESSION_EMAIL_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(email));

  useEffect(() => {
    if (!email) {
      setUser(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchUser(email)
      .then((next) => {
        if (!cancelled) setUser(next);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [email]);

  const login = useCallback((_typedEmail?: string) => {
    localStorage.setItem(SESSION_EMAIL_KEY, DEFAULT_SESSION_EMAIL);
    setEmail(DEFAULT_SESSION_EMAIL);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(SESSION_EMAIL_KEY);
    setEmail(null);
    setUser(null);
  }, []);

  const patchPreference = useCallback(
    async (patch: { darkMode?: boolean; devMode?: boolean }, label: string) => {
      if (!user) return;
      const previous = user;
      setUser({ ...user, ...patch });
      try {
        const saved = await updatePreferences(user.email, patch);
        setUser({
          ...user,
          darkMode: saved.darkMode ?? patch.darkMode ?? user.darkMode,
          devMode: saved.devMode ?? patch.devMode ?? user.devMode,
        });
      } catch {
        setUser(previous);
        message.error(`Could not save ${label} preference`);
      }
    },
    [message, user],
  );

  const setDarkMode = useCallback(
    (darkMode: boolean) => patchPreference({ darkMode }, "dark mode"),
    [patchPreference],
  );

  const setDevMode = useCallback(
    (devMode: boolean) => patchPreference({ devMode }, "dev mode"),
    [patchPreference],
  );

  const value = useMemo(
    () => ({ email, user, loading, login, logout, setDarkMode, setDevMode }),
    [email, user, loading, login, logout, setDarkMode, setDevMode],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside SessionProvider");
  return session;
}
