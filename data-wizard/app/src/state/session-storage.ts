/**
 * Persists the signed-in user id in localStorage.
 *
 * Every access is wrapped because storage can throw (private browsing,
 * blocked site data). When it does, the app still works but the session does
 * not survive a refresh.
 */

/** localStorage key holding the signed-in user id. */
export const SESSION_STORAGE_KEY = "data-wizard.userId";

/** Returns the stored user id, or `null` when absent or unreadable. */
export function readStoredUserId(): string | null {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Stores or clears the signed-in user id. Storage failures are ignored.
 * @param id - User id to store, or `null` to clear.
 */
export function writeStoredUserId(id: string | null): void {
  try {
    if (id === null) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_STORAGE_KEY, id);
    }
  } catch {
    // Storage unavailable: keep the session in memory only.
  }
}
