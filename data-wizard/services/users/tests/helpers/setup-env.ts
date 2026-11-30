/**
 * Test preload: loads the committed defaults from `.env.example`. Values
 * already set in the shell are kept; the personal `.env` is never loaded, so
 * tests behave the same on every machine.
 */
import { fileURLToPath } from "node:url";

process.loadEnvFile(fileURLToPath(new URL("../../.env.example", import.meta.url)));
