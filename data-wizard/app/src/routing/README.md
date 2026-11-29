# Routing

The route table is in [../router.tsx](../router.tsx); the guards are in [guards.tsx](guards.tsx). The table is exported separately from the browser router so tests can mount the same routes in a memory router.

## Routes

| Path | View | Access |
|---|---|---|
| `/sign-in` | Sign In (full page, no header or footer) | Signed out only; signed-in users are sent to `/` |
| `/` | Landing | Signed in |
| `/explorer` | Warehouse Explorer (placeholder) | Signed in |
| `/status` | Service Status (placeholder) | Signed in, dev mode on; otherwise sent to `/` |
| `*` | Not Found | Anyone |

```mermaid
flowchart TD
  req[Request] --> restoring{Session restoring?}
  restoring -- yes --> spin[Full-screen spinner]
  restoring -- no --> path{Path}
  path -- /sign-in --> signedIn1{Signed in?}
  signedIn1 -- yes --> home[Redirect to /]
  signedIn1 -- no --> signin[SignInView]
  path -- "/, /explorer, /status" --> signedIn2{Signed in?}
  signedIn2 -- no --> toSignIn[Redirect to /sign-in]
  signedIn2 -- yes --> layout[AppLayout]
  layout -- /status --> dev{Dev mode?}
  dev -- no --> home
  dev -- yes --> status[StatusView]
  path -- other --> notfound[NotFoundView]
```

## Guards

| Guard | Behavior |
|---|---|
| `RequireAuth` | Renders child routes for a signed-in user; otherwise redirects to `/sign-in`. |
| `PublicOnly` | Renders its children only when signed out; otherwise redirects to `/`. |
| `RequireDevMode` | Renders child routes only with dev mode on. It checks on every render, so turning dev mode off while on `/status` redirects at once. |

`RequireAuth` and `PublicOnly` show a full-screen spinner while a stored session is being restored, so a page refresh never flashes the sign-in page.

## Dependencies
- `react-router` (data mode: `createBrowserRouter`, `Navigate`, `Outlet`)
- `antd` (`Spin`)
