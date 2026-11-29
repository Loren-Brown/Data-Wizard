/**
 * Session state: the signed-in user, their UI preferences, and the actions
 * that change them. All reads and writes go through the injected UserClient.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User, UserClient, UserPreferences } from "../services/user/types.ts";
import { NotSignedInError, UnknownUserError } from "./errors.ts";
import { readStoredUserId, writeStoredUserId } from "./session-storage.ts";

/** `restoring` while the stored session is being checked on mount. */
export type SessionStatus = "restoring" | "ready";

/** Value exposed by {@link useSession}. */
export interface SessionValue {
  user: User | null;
  status: SessionStatus;
  /**
   * Signs in by email. The password is ignored by design.
   * @throws {UnknownUserError} When no user has that email.
   */
  signIn: (email: string) => Promise<User>;
  /** Clears the session. */
  signOut: () => void;
  /** Saves the dark mode preference for the signed-in user. */
  setDarkMode: (enabled: boolean) => Promise<void>;
  /** Saves the dev mode preference for the signed-in user. */
  setDevMode: (enabled: boolean) => Promise<void>;
  /** Saves the signed-in user's private API key. */
  saveApiKey: (apiKey: string) => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Props for {@link SessionProvider}. */
export interface SessionProviderProps {
  client: UserClient;
  children: ReactNode;
}

/**
 * Provides session state to the tree and restores a stored session on mount.
 * @param props - The UserClient to use and the children to render.
 */
export function SessionProvider({ client, children }: SessionProviderProps): React.JSX.Element {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<SessionStatus>(() =>
    readStoredUserId() === null ? "ready" : "restoring",
  );

  // Restore the stored session once. A missing user or a failed lookup
  // clears the stale id so the user lands on sign-in instead of looping.
  useEffect(() => {
    const storedId = readStoredUserId();
    if (storedId === null) return;
    let cancelled = false;
    void client
      .getUser(storedId)
      .catch(() => null)
      .then((restored) => {
        if (cancelled) return;
        if (restored === null) writeStoredUserId(null);
        setUser(restored);
        setStatus("ready");
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  const signIn = useCallback(
    async (email: string): Promise<User> => {
      const found = await client.findByEmail(email);
      if (!found) throw new UnknownUserError(email);
      writeStoredUserId(found.id);
      setUser(found);
      return found;
    },
    [client],
  );

  const signOut = useCallback((): void => {
    writeStoredUserId(null);
    setUser(null);
  }, []);

  /**
   * Saves a preference change and replaces the user with the saved copy.
   * @param change - Preference fields to update.
   */
  const updatePreferences = useCallback(
    async (change: Partial<UserPreferences>): Promise<void> => {
      if (!user) throw new NotSignedInError();
      const updated = await client.updatePreferences(user.id, change);
      setUser(updated);
    },
    [client, user],
  );

  const saveApiKey = useCallback(
    async (apiKey: string): Promise<void> => {
      if (!user) throw new NotSignedInError();
      await client.saveApiKey(user.id, apiKey);
    },
    [client, user],
  );

  const value = useMemo<SessionValue>(
    () => ({
      user,
      status,
      signIn,
      signOut,
      setDarkMode: (enabled) => updatePreferences({ darkMode: enabled }),
      setDevMode: (enabled) => updatePreferences({ devMode: enabled }),
      saveApiKey,
    }),
    [user, status, signIn, signOut, updatePreferences, saveApiKey],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/**
 * Reads the session.
 * @throws When used outside {@link SessionProvider}.
 */
export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}
