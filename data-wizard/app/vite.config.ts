import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const SERVICE_ENV = {
  agent: "VITE_AGENT_URL",
  trino: "VITE_TRINO_SERVICE_URL",
  user: "VITE_USER_URL",
  warehouse: "VITE_WAREHOUSE_URL",
  "data-quality": "VITE_DATA_QUALITY_URL",
} as const;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxy = Object.fromEntries(
    Object.entries(SERVICE_ENV).map(([service, key]) => [
      `/api/${service}`,
      {
        target: env[key],
        changeOrigin: true,
        rewrite: (path: string) => path.replace(new RegExp(`^/api/${service}`), ""),
      },
    ]),
  );

  return {
    plugins: [react()],
    server: { port: Number(env.APP_PORT ?? 5173), proxy },
  };
});
