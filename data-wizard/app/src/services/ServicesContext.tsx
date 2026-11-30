/**
 * Makes the injected service clients available to any component, so views
 * such as Status can call them without threading props. The clients are
 * created once in `main.tsx` (or injected by tests).
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { UserClient } from "./user/types.ts";

/** Every backend client the app uses. Add new services here. */
export interface ServiceClients {
  userClient: UserClient;
}

const ServicesContext = createContext<ServiceClients | null>(null);

/**
 * Provides the service clients to the tree.
 * @param props - The clients and the children to render.
 */
export function ServicesProvider({
  userClient,
  children,
}: ServiceClients & { children: ReactNode }): React.JSX.Element {
  const value = useMemo(() => ({ userClient }), [userClient]);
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
