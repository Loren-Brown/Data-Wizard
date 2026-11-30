/** Browser entry point: mounts the providers and the router. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { AppProviders } from "./AppProviders.tsx";
import { loadConfig } from "./config.ts";
import { createAppRouter } from "./router.tsx";
import { createUserClient } from "./services/user/index.ts";
import { createWarehouseClient } from "./services/warehouse/index.ts";
import { createAgentClient } from "./services/agent/index.ts";
import { createDataQualityClient } from "./services/data-quality/index.ts";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root element in index.html");

const config = loadConfig();
const client = createUserClient(config);
const warehouseClient = createWarehouseClient(config);
const agentClient = createAgentClient(config);
const dataQualityClient = createDataQualityClient(config);
const router = createAppRouter();

createRoot(container).render(
  <StrictMode>
    <AppProviders
      client={client}
      warehouseClient={warehouseClient}
      agentClient={agentClient}
      dataQualityClient={dataQualityClient}
    >
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
