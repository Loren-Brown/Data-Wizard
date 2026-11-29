/**
 * Placeholder for the HTTP UserClient.
 *
 * The User Service API is not specified yet, so every method rejects with a
 * clear error. Replace the bodies once the User Service SPEC defines routes.
 */
import type { UserClient } from "./types.ts";

/** Error raised by every method until the User Service exists. */
export class UserServiceUnavailableError extends Error {
  /** @param baseUrl - The configured User Service URL. */
  constructor(baseUrl: string) {
    super(
      `The User Service at ${baseUrl} is not implemented yet. Set PUBLIC_USE_MOCK_SERVICES=true.`,
    );
    this.name = "UserServiceUnavailableError";
  }
}

/**
 * Creates the HTTP UserClient stub.
 * @param baseUrl - User Service base URL.
 * @returns A client whose methods all reject.
 */
export function createHttpUserClient(baseUrl: string): UserClient {
  const unavailable = (): Promise<never> =>
    Promise.reject(new UserServiceUnavailableError(baseUrl));
  return {
    findByEmail: unavailable,
    getUser: unavailable,
    updatePreferences: unavailable,
    saveApiKey: unavailable,
  };
}
