/**
 * Test preload: loads the committed defaults from `.env.example`, the same
 * file `bun run dev` uses. Values already in the shell are kept. The personal
 * `.env` is deliberately not loaded, so tests behave the same on every machine.
 */
import { fileURLToPath } from "node:url";

process.loadEnvFile(fileURLToPath(new URL("../../.env.example", import.meta.url)));
