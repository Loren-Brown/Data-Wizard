/** Tests for API key encryption (agent plan case 2). */
import { describe, expect, test } from "bun:test";
import { createSecretBox, SecretUnreadableError } from "../../src/secret-box.ts";

/**
 * Builds a 32-byte key filled with one value.
 * @param fill - Byte value.
 */
const keyOf = (fill: number): Uint8Array => new Uint8Array(32).fill(fill);

describe("secret box", () => {
  test("2. encrypt then decrypt returns the original text", async () => {
    const box = createSecretBox(keyOf(1));
    const encrypted = await box.encrypt("sk-test-1234567890abcd");
    expect(await box.decrypt(encrypted)).toBe("sk-test-1234567890abcd");
  });

  test("2. the ciphertext does not contain the plain text", async () => {
    const box = createSecretBox(keyOf(1));
    const encrypted = await box.encrypt("sk-test-1234567890abcd");
    expect(Buffer.from(encrypted.ciphertext).toString("latin1")).not.toContain("sk-test");
  });

  test("2. encrypting the same text twice gives different IVs and ciphertexts", async () => {
    const box = createSecretBox(keyOf(1));
    const first = await box.encrypt("same");
    const second = await box.encrypt("same");
    expect(first.iv).toHaveLength(12);
    expect(Buffer.from(first.iv).equals(Buffer.from(second.iv))).toBe(false);
    expect(Buffer.from(first.ciphertext).equals(Buffer.from(second.ciphertext))).toBe(false);
  });

  test("2. decrypting with a different key throws SecretUnreadableError", async () => {
    const encrypted = await createSecretBox(keyOf(1)).encrypt("secret");
    let caught: unknown;
    try {
      await createSecretBox(keyOf(2)).decrypt(encrypted);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SecretUnreadableError);
  });

  test("2. tampered ciphertext throws SecretUnreadableError", async () => {
    const box = createSecretBox(keyOf(1));
    const encrypted = await box.encrypt("secret");
    const tampered = new Uint8Array(encrypted.ciphertext);
    tampered[0] = (tampered[0] ?? 0) ^ 0xff;
    let caught: unknown;
    try {
      await box.decrypt({ ciphertext: tampered, iv: encrypted.iv });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SecretUnreadableError);
  });

  test("a key that is not 32 bytes is rejected", () => {
    expect(() => createSecretBox(new Uint8Array(16))).toThrow("32 bytes");
  });
});
