/**
 * Makes the injected service clients available to any component, so views
 * such as Status can call them without threading props. The clients are
 * created once in `main.tsx` (or injected by tests).
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { AgentClient } from "./agent/types.ts";
import type { DataQualityClient } from "./data-quality/types.ts";
import type { TransformClient } from "./transform/types.ts";
import type { UserClient } from "./user/types.ts";
import type { WarehouseClient } from "./warehouse/types.ts";

/** Every backend client the app uses. Add new services here. */
export interface ServiceClients {
  userClient: UserClient;
  warehouseClient: WarehouseClient;
  agentClient: AgentClient;
  dataQualityClient: DataQualityClient;
  transformClient: TransformClient;
}

const ServicesContext = createContext<ServiceClients | null>(null);

/**
 * Provides the service clients to the tree.
 * @param props - The clients and the children to render.
 */
export function ServicesProvider({
  userClient,
  warehouseClient,
  agentClient,
  dataQualityClient,
  transformClient,
  children,
}: ServiceClients & { children: ReactNode }): React.JSX.Element {
  const value = useMemo(
    () => ({ userClient, warehouseClient, agentClient, dataQualityClient, transformClient }),
    [userClient, warehouseClient, agentClient, dataQualityClient, transformClient],
  );
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

/**
 * Returns the service clients.
 * @throws When used outside {@link ServicesProvider}.
 */
export function useServices(): ServiceClients {
  const value = useContext(ServicesContext);
  if (!value) throw new Error("useServices must be used inside <ServicesProvider>");
  return value;
}
