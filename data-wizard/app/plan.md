# app - Initial Test Cases

React + TypeScript + react-router + Ant Design frontend, built with Vite and tested with
`bun test` + `@testing-library/react` on a `happy-dom` global environment.

## src/App.tsx
- [ ] Renders the Ant Design layout with the "Data Wizard" title.
- [ ] Shows navigation links for Home and Warehouse Explorer.
- [ ] `/` renders the Home view (welcome card).
- [ ] `/warehouse` renders the example Warehouse Explorer view (Ant Design table of datasets).
- [ ] An unknown route renders the 404 result with a link back home.

## Status view and warehouse picker (approved 2026-11-22)

### Design
- The app calls services through Vite dev-server proxies (`/api/agent` -> `:4001`, ...,
  `/api/warehouse` -> `:4004`), which avoids adding CORS middleware or a new dependency.
- A shared `usePolling(fn, 5000)` hook re-runs a fetch every 5 seconds and on mount.
- **Status view (`/status`, new nav item "Status"):** antd `Table` with one row per service
  (agent, trino, user, warehouse, data-quality): name, antd `Badge` (green "Healthy", orange
  "Degraded", red "Unreachable"), response time, last checked, and any dependency errors the
  service reports (for example a down Postgres or Trino container). Polls every 5 seconds.
  Containers are not listed directly.
- **Warehouse Explorer (`/warehouse`):** replaces the static table. antd `Select` lists warehouses
  from `GET /api/warehouse/warehouses`; an antd `Badge` shows the selected warehouse's connection
  status (refreshed every 5 seconds). When the selected warehouse is online, an antd `Tree`
  shows schemas with their tables; when offline, an antd `Alert` says it is unavailable.

### src/api.ts
- [ ] `checkServiceHealth(name)` returns `healthy` with `latencyMs` on a 200 response.
- [ ] `checkServiceHealth(name)` returns `degraded` with the dependency error messages on a `503` degraded body.
- [ ] `checkServiceHealth(name)` returns `unreachable` when fetch rejects or returns another non-200.
- [ ] `fetchWarehouses`, `fetchWarehouseStatus(id)`, `fetchWarehouseSchemas(id)` call the expected `/api/warehouse/...` URLs.

### src/hooks/usePolling.ts
- [ ] Calls the function immediately on mount.
- [ ] Calls it again after each interval elapses.
- [ ] Stops polling after unmount.
- [ ] Restarts immediately (no wait for the interval) when the callback changes.

### Status view
- [ ] Navigation shows a "Status" link and `/status` renders the Status view.
- [ ] Renders one row per service (5 rows).
- [ ] Shows "Healthy" for services whose health check succeeds and "Unreachable" for those that fail.
- [ ] Shows "Degraded" plus the dependency error (for example "postgres: connection refused") for degraded services.

### Warehouse Explorer
- [ ] The picker lists all warehouses returned by the API (1 real + 3 fake).
- [ ] Selecting the real warehouse shows an "Online" status badge and a tree of schemas and tables.
- [ ] Selecting a fake warehouse shows an "Offline" badge and an "unavailable" alert, with no tree.
- [ ] The status badge updates on the next 5-second poll when the status changes.
- [ ] Switching to another warehouse checks its status immediately instead of waiting for the next poll.

## Header-Sider layout (2026-11-22, sidebar design chosen by the developer)

### Design
- antd Header-Sider layout. The header holds the title and a horizontal nav `Menu`. Home and
  Status remain full-width content views.
- Warehouse Explorer uses the document-style section: a `Breadcrumb` above a panel with a light
  `Sider`. The sidebar's inline `Menu` lists the warehouses, each with a status dot, and replaces
  the `Select` picker. Every warehouse's status is polled every 5 seconds.

### Test cases
- [x] Navigation links render inside the layout header.
- [x] `/warehouse` renders a "Warehouse Explorer" breadcrumb and the warehouse sidebar menu.
- [x] The sidebar menu lists all warehouses (1 real + 3 fake).
- [x] Each sidebar item shows its warehouse's status dot (green online, red offline).
- [x] Before a selection, the content prompts the user to select a warehouse.
- [x] Selecting the real warehouse shows Online, a breadcrumb with its name, and its schema/table tree.
- [x] Selecting a fake warehouse shows Offline and an unavailable alert, with no tree.
- [x] Switching warehouses shows the new status without waiting for the next poll.
- [x] Status updates on the next poll.

## Fake login, user menu, and dark mode (approved 2026-11-22)

### Design
- Fake login at `/login`: prefilled email/password; any submit stores
  `loren.brown@realfakedomain.com` in `localStorage` (`dw.session.email`) and loads that user.
- Authenticated shell: header with nav + user `Avatar`/`Dropdown` (Dark Mode switch + Logout).
- Dark Mode persists via `PUT /api/user/users/:email/preferences` and the root theme algorithm.
- Logout clears localStorage and returns to `/login`. Session survives reload.

### Test cases
- [x] `login()` stores Loren's email even when another email was typed; `logout()` clears it.
- [x] A stored session is restored and the user is loaded from the user service.
- [x] `setDarkMode` sends a `PUT` and updates state; a failed `PUT` switches back.
- [x] Login form is prefilled with `loren.brown@realfakedomain.com` and `password`.
- [x] Submitting any credentials lands on Home showing "Loren Brown".
- [x] Unauthenticated `/warehouse` shows login; authenticated `/login` redirects to Home.
- [x] User icon opens a menu with Dark Mode and Logout.
- [x] Toggling Dark Mode flips the switch; Logout returns to login and clears localStorage.
- [x] `fetchUser` / `updatePreferences` call the expected user-service URLs.

## Dev Mode preference (2026-11-22)
- [x] Users table has `dev_mode`; preferences GET/PUT include `devMode`.
- [x] User menu has a Dev Mode switch next to Dark Mode.
- [x] With Dev Mode on, Status appears in the nav; turning it off hides Status.
- [x] Visiting `/status` with Dev Mode off redirects to Home.
- [x] `setDevMode` persists via PUT and rolls back on failure.
