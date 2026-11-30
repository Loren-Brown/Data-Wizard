/**
 * Persists the signed-in user's email in localStorage, so a refresh restores
 * the session (the users service looks users up by email).
 *
 * Every access is wrapped because storage can throw (private browsing,
 * blocked site data). When it does, the app still works but the session does
 * not survive a refresh.
 */

/** localStorage key holding the signed-in user's email. */
export const SESSION_STORAGE_KEY = "data-wizard.userEmail";

/** Key used by earlier versions (stored a mock user id); cleared on read. */
export const LEGACY_SESSION_STORAGE_KEY = "data-wizard.userId";

/** Returns the stored email, or `null` when absent or unreadable. */
export function readStoredEmail(): string | null {
  try {
    window.localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
    return window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Stores or clears the signed-in email. Storage failures are ignored.
 * @param email - Email to store, or `null` to clear.
 */
export function writeStoredEmail(email: string | null): void {
  try {
    if (email === null) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_STORAGE_KEY, email);
    }
  } catch {
    // Storage unavailable: keep the session in memory only.
  }
}
