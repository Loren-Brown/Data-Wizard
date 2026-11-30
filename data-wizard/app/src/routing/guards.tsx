/**
 * Route guards. Each waits for session restore before deciding, so a page
 * refresh never flashes the sign-in screen.
 */
import type { ReactNode } from "react";
import { Navigate, Outlet } from "react-router";
import { Spin } from "antd";
import { useSession } from "../state/SessionContext.tsx";

/** Full-screen spinner shown while the stored session is checked. */
function Restoring(): React.JSX.Element {
  return <Spin fullscreen description="Loading" />;
}

/** Renders child routes for signed-in users; otherwise redirects to sign-in. */
export function RequireAuth(): React.JSX.Element {
  const { user, status } = useSession();
  if (status === "restoring") return <Restoring />;
  if (!user) return <Navigate to="/sign-in" replace />;
  return <Outlet />;
}

/**
 * Renders its children only for signed-out users; otherwise redirects home.
 * @param props - The public page to render.
 */
export function PublicOnly({ children }: { children: ReactNode }): React.JSX.Element {
  const { user, status } = useSession();
  if (status === "restoring") return <Restoring />;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/**
 * Renders child routes only when dev mode is on; otherwise redirects home.
 * Re-evaluates on every render, so turning dev mode off redirects at once.
 */
export function RequireDevMode(): React.JSX.Element {
  const { user } = useSession();
  if (!user?.preferences.devMode) return <Navigate to="/" replace />;
  return <Outlet />;
}
