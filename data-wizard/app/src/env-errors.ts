/** Errors for missing or invalid environment variables. */

/** Hint appended to every message: the scripts load `.env.example`. */
const HINT = 'Start with "bun run dev" or "bun run build" so .env.example is loaded, or set it in .env.';

/** Raised when a required environment variable is missing or invalid. */
export class EnvConfigError extends Error {
  /**
   * @param name - Variable name.
   * @param problem - What is wrong with it.
   */
  constructor(name: string, problem: string) {
    super(`${name} ${problem}. ${HINT}`);
    this.name = "EnvConfigError";
  }
}

/**
 * Returns a variable's value, or throws when it is unset or empty.
 * @param name - Variable name, used in the error message.
 * @param value - The value read from the environment.
 * @throws {EnvConfigError} When the value is missing.
 */
export function requireValue(name: string, value: string | undefined): string {
  if (value === undefined || value.trim() === "") {
    throw new EnvConfigError(name, "is not set");
  }
  return value;
}
