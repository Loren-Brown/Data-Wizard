/**
 * Agent settings: the model and OpenRouter API key each user's agent runs with.
 *   GET    /users/agent-settings/{userId}          settings, with only a key hint
 *   PUT    /users/agent-settings/{userId}          save model (and key)
 *   DELETE /users/agent-settings/{userId}/api-key  remove the key
 *   GET    /users/agent-settings/{userId}/secret   model + decrypted key (agent service only)
 */
import { HttpError, notFound, readJson } from "../http.ts";
import type { UsersRepository } from "../storage/repository.ts";
import { SecretUnreadableError } from "../secret-box.ts";
import type { AgentSecret, AgentSettings, StoredAgentSettings } from "../types.ts";
import { parseAgentSettingsUpdate, requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/** Keys shorter than this get no hint, so the hint never reveals most of a key. */
const HINT_MIN_KEY_LENGTH = 12;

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

/**
 * Builds the app-facing view of stored settings. Never includes the key.
 * @param userId - User UUID.
 * @param stored - Stored settings, or `null` when nothing is saved.
 */
function toPublic(userId: string, stored: StoredAgentSettings | null): AgentSettings {
  return {
    userId,
    model: stored?.model ?? null,
    hasApiKey: stored?.apiKey != null,
    apiKeyHint: stored?.apiKeyHint ?? null,
    updatedAt: stored?.updatedAt ?? null,
  };
}

/**
 * Returns the last 4 characters of a key, or `null` for short keys.
 * @param apiKey - Plain key.
 */
function hintFor(apiKey: string): string | null {
  return apiKey.length >= HINT_MIN_KEY_LENGTH ? apiKey.slice(-4) : null;
}

/** Returns the user's agent settings (no key). */
export const getAgentSettings: Handler = async ({ params, repository }) => {
  const userId = await requireUser(params, repository);
  return { status: 200, body: toPublic(userId, await repository.getAgentSettings(userId)) };
};

/** Saves the model and, when given, a new encrypted key. */
export const saveAgentSettings: Handler = async ({ params, request, repository, secretBox }) => {
  const userId = requireUuidParam(params.userId, "userId");
  const update = parseAgentSettingsUpdate(await readJson(request));
  if (!(await repository.userExists(userId))) throw notFound("User");

  if (update.apiKey === undefined) {
    // A model-only save needs a key already on file.
    const stored = await repository.getAgentSettings(userId);
    if (stored?.apiKey == null) {
      throw new HttpError(400, "validation_failed", "apiKey is required when no key is saved", "apiKey");
    }
    return { status: 200, body: toPublic(userId, await repository.saveAgentSettings(userId, { model: update.model })) };
  }

  const secret = await secretBox.encrypt(update.apiKey);
  const saved = await repository.saveAgentSettings(userId, {
    model: update.model,
    apiKey: { secret, hint: hintFor(update.apiKey) },
  });
  return { status: 200, body: toPublic(userId, saved) };
};

/** Removes the user's saved key; the model is kept. */
export const removeAgentApiKey: Handler = async ({ params, repository }) => {
  const userId = await requireUser(params, repository);
  await repository.clearAgentApiKey(userId);
  return { status: 204 };
};

/**
 * Returns the model and decrypted key. Internal: called by the agent
 * service, never by the app.
 */
export const getAgentSecret: Handler = async ({ params, repository, secretBox }) => {
  const userId = await requireUser(params, repository);
  const stored = await repository.getAgentSettings(userId);
  if (stored?.apiKey == null) throw notFound("Agent API key");
  try {
    const body: AgentSecret = { userId, model: stored.model, apiKey: await secretBox.decrypt(stored.apiKey) };
    return { status: 200, body };
  } catch (error) {
    if (!(error instanceof SecretUnreadableError)) throw error;
    throw new HttpError(
      409,
      "api_key_unreadable",
      "The saved API key cannot be read (the encryption key changed). Save the key again.",
    );
  }
};
