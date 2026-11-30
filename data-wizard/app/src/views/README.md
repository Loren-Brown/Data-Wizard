# Views

One folder per page. Each view uses Ant Design components only. Views opened from a header tab (Explorer, Status) have no page title, since the tab already names them; this leaves more room for content. The landing page keeps its "Data Wizard" heading, which is the product name, not the tab name.

| View | Folder | Route | Summary |
|---|---|---|---|
| Sign In | `sign-in/` | `/sign-in` | Full-page card with Email and Password. Looks the user up by email through the users service (the `data-wizard` database); the password is ignored. Shows "No user found for that email." for an unknown email and "Sign-in failed. Try again." for other errors, including the service being down. The helper text shows the default user, `loren.brown@data-wizard.demo`. |
| Landing | `landing/` | `/` | Project description and an "App tour" card with a video placeholder. |
| Explorer | `explorer/` | `/explorer` | Warehouse Explorer; see [below](#warehouse-explorer). |
| Status | `status/` | `/status` | Dev mode only. One line per backend service (the users, warehouse, and agent services): a coloured status dot (green healthy, red unavailable, blue checking), then the name, state, each dependency's state (e.g. "Database: ok", "Users service: ok"), and the last check time. Re-checked every 5 seconds; a top-right toast appears when a service becomes unavailable. See [service health](../services/health/README.md). |
| Not Found | `not-found/` | `*` | 404 result with a "Back home" button. |

Sign In and Not Found render without the app header and footer. The others render inside [AppLayout](../layout/README.md).

## Warehouse Explorer

Browse the signed-in user's warehouses through the [warehouse service](../services/warehouse/README.md) (`WarehouseClient`).

```mermaid
flowchart LR
  tree["DirectoryTree (left 1/3)<br/>warehouse → schema → table/view"] -- "expand warehouse:<br/>describeWarehouse (once)" --> tree
  tree -- "select table" --> viewer["Sample viewer (right 2/3)<br/>Sample tab: sampleData, auto-loaded<br/>Columns tab"]
  viewer -- "mobile: swipe right / Back" --> tree
```

- **Layout (md and up):** an antd `Tree.DirectoryTree` fills the left third (`Col span={8}`) and the sample viewer the right two thirds (`Col span={16}`). Both panels fill the page height and scroll on their own (the layout gives views the remaining viewport height; see [layout](../layout/README.md)).
- **Layout (mobile, below md):** one panel at a time.
  - Selecting a table swaps the tree for the sample viewer.
  - **Swiping right** returns to the tree. The swipe must be at least 60px and mostly horizontal, so vertical scrolling never triggers it.
  - A **Back** button in the viewer's header does the same, for anyone who can't swipe.
  - The table stays selected in the tree.
- **Tree:**
  - The top level lists the user's warehouses (`listWarehouses`), each with its environment `Tag`.
  - Clicking a warehouse or schema expands or collapses it.
  - The first warehouse opens on load. Others load their description (`describeWarehouse`) the first time they're expanded, show "Loading…" meanwhile, and are not reloaded when collapsed and expanded again.
  - When a description arrives, its schemas expand; tables and views have their own icons.
  - An unreachable warehouse shows the service's error under its node with a **Retry** link. The other warehouses stay usable.
- **Sample viewer:**
  - Selecting a table loads its sample immediately (`sampleData`, default 25 rows).
  - Changing the **Sample size** (1–1000) or pressing **Reload** fetches again. The previous rows stay visible under a loading overlay.
  - `NULL` shows as a grey italic "NULL". A failed sample shows the service's message.
  - The **Columns** tab lists each column's name, Postgres type, nullable (Yes/No), and a "Primary key" tag.
  - The Sample/Columns tab bar is pinned under the viewer's header; only the active tab's content scrolls.
- **Empty and error states:** "No warehouses: add one in Connections" when the user has none; an error `Alert` if the list itself fails; "Select a table to see a data sample." before a table is picked.
- **Stale replies:**
  - Descriptions are stored per warehouse id, with a request counter per warehouse so a Retry wins over an earlier reply.
  - Each sample result is tagged with its request (size and reload count), and the viewer remounts per table, so a reply for an earlier selection is never shown.
- **Not yet included:** column data quality, transforms, and the "Show original" toggle (later plans).


### Data quality (`explorer/quality.tsx`)
Data quality checks go through the [data quality service](../services/data-quality/README.md), and results are cached in `state/QualityContext.tsx`.

- **Evaluate:** right-click a **table** in the tree to check every column, or a **column** (its Sample header or its Columns-tab row) to check just that column. A small spinner shows next to the table or column until the check finishes (up to 120 s).
- **Colours:** a checked column gets a coloured dot: **green** at 0, **yellow** above 0 and below 5, **red** at 5 or more. The Columns tab's **Quality** column shows the score (`1.5 / 5`) or "Not checked".
- **Hover:** hovering a checked column shows a `Popover` with the score, the check time, and each active issue (name, description, `+weight`, and attributes).
- **Cache:** opening a table loads its stored results once, and every Evaluate response is merged in, so results survive switching tables. A check that's already running isn't started twice.
- **Errors:** failures show a toast. If the user has no saved key, the toast says to set one in user settings → Open AI Key.

## Tests
- `sign-in/tests/SignInView.test.tsx`: known and unknown email, form validation, no header or footer, client failure, the default-user helper text, and sign-in with the default email
- `landing/tests/LandingView.test.tsx`: description and video placeholder
- `explorer/tests/ExplorerView.test.tsx`:
  - tree: warehouses as top-level nodes with environment tags, the first opening automatically, lazy description loaded once, an unavailable warehouse with Retry, the empty state, a failed list, and a slow reply never showing under another warehouse
  - sample viewer: the prompt before selection, an auto-loaded sample with NULLs, pinned tabs (only the tab content scrolls), the sample size reloading, Reload, the Columns tab, switching tables, and a failed sample
  - layout: the 1/3 and 2/3 columns on desktop
  - mobile: the tree swapped for the viewer, a right swipe returning (with the table still selected), short, vertical, or leftward swipes ignored, the Back button, and no Back button on desktop

- `status/tests/StatusView.test.tsx`: one line per service with a status dot, healthy and unavailable states, the toast, the warehouse and agent services and their dependencies, and the 5-second interval

Not Found is covered by the routing tests in `src/tests/router.test.tsx`.

## Dependencies
- `antd`
- `react-router` (`useNavigate`)
- Session context (`useSession`)
- `services/warehouse` (`WarehouseClient`, through `useServices`)
- `services/data-quality` and `state/QualityContext.tsx` (data quality in the Explorer)
- `@ant-design/icons` (Explorer tree and toolbar icons)
