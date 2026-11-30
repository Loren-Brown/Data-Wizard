/**
 * Browser-only storage for each user's OpenAI API key. The key is kept in
 * localStorage on this device and is never sent to the Data Wizard services.
 */

/** Raised when the key cannot be written (e.g. storage blocked or full). */
export class OpenAiKeyStorageError extends Error {
  constructor(cause: unknown) {
    super("Could not save the Open AI key in this browser", { cause });
    this.name = "OpenAiKeyStorageError";
  }
}

/**
 * Returns the localStorage key holding a user's Open AI key.
 * @param userId - User UUID.
 */
export function openAiKeyStorageKey(userId: string): string {
  return `data-wizard.openAiKey.${userId}`;
}

/**
 * Reads a user's saved key.
 * @param userId - User UUID.
 * @returns The key, or `null` when none is saved or storage is unreadable.
 */
export function readOpenAiKey(userId: string): string | null {
  try {
    return window.localStorage.getItem(openAiKeyStorageKey(userId));
  } catch {
    return null;
  }
}

/**
 * Saves a user's key exactly as given.
 * @param userId - User UUID.
 * @param openAiKey - Key text.
 * @throws {OpenAiKeyStorageError} When storage is unavailable.
 */
export function saveOpenAiKey(userId: string, openAiKey: string): void {
  try {
    window.localStorage.setItem(openAiKeyStorageKey(userId), openAiKey);
  } catch (error) {
    throw new OpenAiKeyStorageError(error);
  }
}
