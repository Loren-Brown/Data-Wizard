/** Tests for browser-only Open AI key storage (users plan case 27, storage layer). */
import { describe, expect, test } from "bun:test";
import { OpenAiKeyStorageError, openAiKeyStorageKey, readOpenAiKey, saveOpenAiKey } from "../open-ai-key-storage.ts";
import { withUnavailableStorage } from "../../../test/helpers.tsx";

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const KEY = "-----BEGIN PRIVATE KEY-----\nline-one\nline-two\n-----END PRIVATE KEY-----";

describe("api key storage", () => {
  test("saves and reads a multi-line key unchanged, per user", () => {
    saveOpenAiKey(USER, KEY);
    expect(readOpenAiKey(USER)).toBe(KEY);
    expect(readOpenAiKey(OTHER)).toBeNull();
    expect(window.localStorage.getItem(openAiKeyStorageKey(USER))).toBe(KEY);
  });

  test("the storage key includes the user id", () => {
    expect(openAiKeyStorageKey(USER)).toBe(`data-wizard.openAiKey.${USER}`);
  });

  test("unavailable storage: save throws OpenAiKeyStorageError, read returns null", async () => {
    await withUnavailableStorage(() => {
      expect(() => {
        saveOpenAiKey(USER, KEY);
      }).toThrow(OpenAiKeyStorageError);
      expect(readOpenAiKey(USER)).toBeNull();
    });
  });
});
