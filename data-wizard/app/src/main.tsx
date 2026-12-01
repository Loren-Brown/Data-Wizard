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
import { createTransformClient } from "./services/transform/index.ts";
import { createMockWarehouseClient } from "./services/warehouse/mock-warehouse-client.ts";
import { isMockTransformClient } from "./services/transform/mock-transform-client.ts";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root element in index.html");

const config = loadConfig();
const client = createUserClient(config);
const transformClient = createTransformClient(config);
// The mock warehouse serves the mock transform client's virtual tables.
const warehouseClient =
  isMockTransformClient(transformClient)
    ? createMockWarehouseClient(undefined, transformClient.virtualTablesFor)
    : createWarehouseClient(config);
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
      transformClient={transformClient}
    >
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
