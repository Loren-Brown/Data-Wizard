/**
 * Dev server. Bun bundles `public/index.html` and its imports on request,
 * with hot reload. Every path serves the page so client routing works.
 *
 * Host and port come from `APP_HOST` and `APP_PORT`. There are no defaults in
 * code: `bun run dev` loads `.env.example`, then `.env` on top of it.
 */
import index from "../public/index.html";
import { EnvConfigError, requireValue } from "./env-errors.ts";

const hostname = requireValue("APP_HOST", process.env.APP_HOST);
const port = Number(requireValue("APP_PORT", process.env.APP_PORT));
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new EnvConfigError("APP_PORT", "must be a port number between 1 and 65535");
}

const server = Bun.serve({
  hostname,
  port,
  routes: { "/*": index },
  development: { hmr: true, console: true },
});

console.log(`Data Wizard app running at ${server.url.toString()}`);
