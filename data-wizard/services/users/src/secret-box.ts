/**
 * Encrypts and decrypts saved secrets (users' OpenRouter API keys) with
 * AES-256-GCM, using Web Crypto (built into Bun). Each encryption uses a new
 * random 12-byte IV; GCM's tag makes tampering or a wrong key detectable.
 */
import type { EncryptedSecret } from "./types.ts";

/** Required key length for AES-256. */
export const SECRET_KEY_BYTES = 32;

/** IV length recommended for AES-GCM. */
const IV_BYTES = 12;

/** Raised when a secret cannot be decrypted (wrong key or corrupted data). */
export class SecretUnreadableError extends Error {
  constructor(cause: unknown) {
    super("The saved secret cannot be decrypted", { cause });
    this.name = "SecretUnreadableError";
  }
}

/** Encrypts and decrypts short text secrets. */
export interface SecretBox {
  /**
   * Encrypts text.
   * @param plain - Text to encrypt.
   */
  encrypt(plain: string): Promise<EncryptedSecret>;
  /**
   * Decrypts a secret made by {@link SecretBox.encrypt}.
   * @param secret - Ciphertext and IV.
   * @throws {SecretUnreadableError} With the wrong key or altered data.
   */
  decrypt(secret: EncryptedSecret): Promise<string>;
}

/**
 * Creates a secret box for one encryption key.
 * @param keyBytes - 32 raw key bytes.
 * @throws {Error} When the key is not 32 bytes.
 */
export function createSecretBox(keyBytes: Uint8Array): SecretBox {
  if (keyBytes.length !== SECRET_KEY_BYTES) {
    throw new Error(`The encryption key must be ${String(SECRET_KEY_BYTES)} bytes`);
  }
  // Imported once, on first use, so creating the box stays synchronous.
  const key = crypto.subtle.importKey("raw", new Uint8Array(keyBytes), "AES-GCM", false, ["encrypt", "decrypt"]);

  return {
    async encrypt(plain) {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key, new TextEncoder().encode(plain));
      return { ciphertext: new Uint8Array(encrypted), iv };
    },

    async decrypt(secret) {
      try {
        const plain = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: new Uint8Array(secret.iv) },
          await key,
          new Uint8Array(secret.ciphertext),
        );
        return new TextDecoder().decode(plain);
      } catch (error) {
        throw new SecretUnreadableError(error);
      }
    },
  };
}
