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
import { readStoredEmail, writeStoredEmail } from "./session-storage.ts";

/** The signed-in user together with their preferences. */
export interface SessionUser extends User {
  preferences: UserPreferences;
}

/** `restoring` while the stored session is being checked on mount. */
export type SessionStatus = "restoring" | "ready";

/** Value exposed by {@link useSession}. */
export interface SessionValue {
  user: SessionUser | null;
  status: SessionStatus;
  /**
   * Signs in by email. The password is ignored by design.
   * @throws {UnknownUserError} When no user has that email.
   */
  signIn: (email: string) => Promise<SessionUser>;
  /** Clears the session. */
  signOut: () => void;
  /** Saves the dark mode preference for the signed-in user. */
  setDarkMode: (enabled: boolean) => Promise<void>;
  /** Saves the dev mode preference for the signed-in user. */
  setDevMode: (enabled: boolean) => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/**
 * Looks a user up by email and loads their preferences.
 * @param client - UserClient.
 * @param email - Email to look up.
 * @returns The session user, or `null` when no user has that email.
 */
async function loadSessionUser(client: UserClient, email: string): Promise<SessionUser | null> {
  const user = await client.findByEmail(email);
  if (!user) return null;
  const { darkMode, devMode } = await client.getPreferences(user.userId);
  return { ...user, preferences: { darkMode, devMode } };
}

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
  const [user, setUser] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<SessionStatus>(() =>
    readStoredEmail() === null ? "ready" : "restoring",
  );

  // Restore the stored session once. An unknown email or a failed lookup
  // clears the stored value so the user lands on sign-in instead of looping.
  useEffect(() => {
    const storedEmail = readStoredEmail();
    if (storedEmail === null) return;
    let cancelled = false;
    void loadSessionUser(client, storedEmail)
      .catch(() => null)
      .then((restored) => {
        if (cancelled) return;
        if (restored === null) writeStoredEmail(null);
        setUser(restored);
        setStatus("ready");
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  const signIn = useCallback(
    async (email: string): Promise<SessionUser> => {
      const found = await loadSessionUser(client, email);
      if (!found) throw new UnknownUserError(email);
      writeStoredEmail(found.email);
      setUser(found);
      return found;
    },
    [client],
  );

  const signOut = useCallback((): void => {
    writeStoredEmail(null);
    setUser(null);
  }, []);

  /**
   * Saves a preference change and applies the saved values.
   * @param change - Preference fields to update.
   */
  const updatePreferences = useCallback(
    async (change: Partial<UserPreferences>): Promise<void> => {
      if (!user) throw new NotSignedInError();
      const { darkMode, devMode } = await client.updatePreferences(user.userId, change);
      setUser({ ...user, preferences: { darkMode, devMode } });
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
    }),
    [user, status, signIn, signOut, updatePreferences],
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
