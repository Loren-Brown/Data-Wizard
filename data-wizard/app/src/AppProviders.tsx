/**
 * Top-level providers: session state, then the Ant Design theme driven by the
 * signed-in user's dark mode preference.
 */
import type { ReactNode } from "react";
import { App as AntApp, ConfigProvider } from "antd";
import { SessionProvider, useSession } from "./state/SessionContext.tsx";
import { getThemeConfig } from "./theme/theme.ts";
import type { UserClient } from "./services/user/types.ts";

/** Props for {@link AppProviders}. */
export interface AppProvidersProps {
  client: UserClient;
  children: ReactNode;
  /**
   * Enable Ant Design animations. Defaults to `true`. Tests pass `false`
   * because the test DOM never fires animation-end events.
   */
  motion?: boolean;
}

/**
 * Wraps the app in every provider it needs.
 * @param props - The UserClient and the app tree.
 */
export function AppProviders({
  client,
  children,
  motion = true,
}: AppProvidersProps): React.JSX.Element {
  return (
    <SessionProvider client={client}>
      <ThemedApp motion={motion}>{children}</ThemedApp>
    </SessionProvider>
  );
}

/** Applies the user's theme and Ant Design's App context (message, modal). */
function ThemedApp({
  children,
  motion,
}: {
  children: ReactNode;
  motion: boolean;
}): React.JSX.Element {
  const { user } = useSession();
  return (
    <ConfigProvider theme={getThemeConfig(user?.preferences.darkMode ?? false, { motion })}>
      <AntApp>{children}</AntApp>
    </ConfigProvider>
  );
}
