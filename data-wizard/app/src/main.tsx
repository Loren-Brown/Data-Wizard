/** Browser entry point: mounts the providers and the router. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { AppProviders } from "./AppProviders.tsx";
import { loadConfig } from "./config.ts";
import { createAppRouter } from "./router.tsx";
import { createUserClient } from "./services/user/index.ts";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root element in index.html");

const client = createUserClient(loadConfig());
const router = createAppRouter();

createRoot(container).render(
  <StrictMode>
    <AppProviders client={client}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
