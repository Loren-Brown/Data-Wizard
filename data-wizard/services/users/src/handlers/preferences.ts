/** GET and POST /users/app-preferences/{userId}. */
import { notFound, readJson } from "../http.ts";
import type { UsersRepository } from "../storage/repository.ts";
import { parsePreferencesUpdate, requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/**
 * Validates the userId parameter and checks the user exists.
 * @param params - Path parameters.
 * @param repository - Data access.
 * @returns The user id.
 */
async function requireUser(params: Record<string, string>, repository: UsersRepository): Promise<string> {
  const userId = requireUuidParam(params.userId, "userId");
  if (!(await repository.userExists(userId))) throw notFound("User");
  return userId;
}

/** Returns the user's preferences, or the defaults if none are stored. */
export const getPreferences: Handler = async ({ params, repository }) => {
  const userId = await requireUser(params, repository);
  const stored = await repository.getPreferences(userId);
  return { status: 200, body: stored ?? { userId, darkMode: false, devMode: false } };
};

/** Merges a partial update into the user's preferences and returns them. */
export const updatePreferences: Handler = async ({ params, request, repository }) => {
  const userId = requireUuidParam(params.userId, "userId");
  const update = parsePreferencesUpdate(await readJson(request));
  if (!(await repository.userExists(userId))) throw notFound("User");
  return { status: 200, body: await repository.upsertPreferences(userId, update) };
};
