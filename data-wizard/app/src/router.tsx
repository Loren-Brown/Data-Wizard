/**
 * Route table. Exported separately from the browser router so tests can mount
 * the same routes in a memory router.
 */
import { createBrowserRouter, type RouteObject } from "react-router";
import { AppLayout } from "./layout/AppLayout.tsx";
import { PublicOnly, RequireAuth, RequireDevMode } from "./routing/guards.tsx";
import { ExplorerView } from "./views/explorer/ExplorerView.tsx";
import { LandingView } from "./views/landing/LandingView.tsx";
import { NotFoundView } from "./views/not-found/NotFoundView.tsx";
import { SignInView } from "./views/sign-in/SignInView.tsx";
import { StatusView } from "./views/status/StatusView.tsx";

/** All app routes. See `src/routing/README.md`. */
export const routes: RouteObject[] = [
  {
    path: "/sign-in",
    element: (
      <PublicOnly>
        <SignInView />
      </PublicOnly>
    ),
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <LandingView /> },
          { path: "explorer", element: <ExplorerView /> },
          {
            element: <RequireDevMode />,
            children: [{ path: "status", element: <StatusView /> }],
          },
        ],
      },
    ],
  },
  { path: "*", element: <NotFoundView /> },
];

/** Creates the browser router used by the running app. */
export function createAppRouter(): ReturnType<typeof createBrowserRouter> {
  return createBrowserRouter(routes);
}
