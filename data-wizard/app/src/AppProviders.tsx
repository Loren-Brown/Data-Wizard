/**
 * Top-level providers: the service clients, session state, then the Ant
 * Design theme driven by the signed-in user's dark mode preference.
 */
import type { ReactNode } from "react";
import { App as AntApp, ConfigProvider } from "antd";
import { ServicesProvider } from "./services/ServicesContext.tsx";
import { QualityProvider } from "./state/QualityContext.tsx";
import { SessionProvider, useSession } from "./state/SessionContext.tsx";
import { getThemeConfig } from "./theme/theme.ts";
import type { UserClient } from "./services/user/types.ts";
import type { WarehouseClient } from "./services/warehouse/types.ts";
import type { AgentClient } from "./services/agent/types.ts";
import type { DataQualityClient } from "./services/data-quality/types.ts";
import type { ExportFile, TransformClient } from "./services/transform/types.ts";
import { TransformProvider } from "./state/TransformContext.tsx";

/** Props for {@link AppProviders}. */
export interface AppProvidersProps {
  client: UserClient;
  warehouseClient: WarehouseClient;
  agentClient: AgentClient;
  dataQualityClient: DataQualityClient;
  transformClient: TransformClient;
  children: ReactNode;
  /** Receives exported files; defaults to a browser download (tests inject a recorder). */
  download?: (file: ExportFile) => void;
  /**
   * Enable Ant Design animations. Defaults to `true`. Tests pass `false`
   * because the test DOM never fires animation-end events.
   */
  motion?: boolean;
}

/**
 * Wraps the app in every provider it needs.
 * @param props - The service clients and the app tree.
 */
export function AppProviders({
  client,
  warehouseClient,
  agentClient,
  dataQualityClient,
  transformClient,
  children,
  motion = true,
  download,
}: AppProvidersProps): React.JSX.Element {
  return (
    <ServicesProvider
      userClient={client}
      warehouseClient={warehouseClient}
      agentClient={agentClient}
      dataQualityClient={dataQualityClient}
      transformClient={transformClient}
    >
      <SessionProvider client={client}>
        <ThemedApp motion={motion} {...(download ? { download } : {})}>
          {children}
        </ThemedApp>
      </SessionProvider>
    </ServicesProvider>
  );
}

/** Applies the user's theme and Ant Design's App context (message, modal). */
function ThemedApp({
  children,
  motion,
  download,
}: {
  children: ReactNode;
  motion: boolean;
  download?: (file: ExportFile) => void;
}): React.JSX.Element {
  const { user } = useSession();
  return (
    <ConfigProvider theme={getThemeConfig(user?.preferences.darkMode ?? false, { motion })}>
      <AntApp>
        <QualityProvider>
          <TransformProvider {...(download ? { download } : {})}>{children}</TransformProvider>
        </QualityProvider>
      </AntApp>
    </ConfigProvider>
  );
}
