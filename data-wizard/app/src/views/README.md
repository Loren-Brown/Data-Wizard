# Views

One folder per page. Each view uses Ant Design components only. Views opened from a header tab (Explorer, Status) have no page title, since the tab already names them; this leaves more room for content. The landing page keeps its "Data Wizard" heading, which is the product name, not the tab name.

| View | Folder | Route | Summary |
|---|---|---|---|
| Sign In | `sign-in/` | `/sign-in` | Full-page card with Email and Password. Looks the user up by email through the users service (the `data-wizard` database); the password is ignored. Shows "No user found for that email." for an unknown email and "Sign-in failed. Try again." for other errors, including the service being down. The helper text shows the default user, `loren.brown@data-wizard.demo`. |
| Landing | `landing/` | `/` | The project's root `README.md`, rendered in a card by the [Markdown reader](../components/markdown-document/README.md). The README is bundled at build time (and reloads with the dev server); its repository links open the files on GitHub (`PUBLIC_REPOSITORY_URL`) in a new tab. |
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


### Data quality (`explorer/quality.tsx`)
Data quality checks go through the [data quality service](../services/data-quality/README.md), and results are cached in `state/QualityContext.tsx`.

- **Evaluate:** right-click a **table** in the tree to check every column, or a **column** (its Sample header or its Columns-tab row) to check just that column. A small spinner shows next to the table or column until the check finishes (up to 120 s).
- **Colours:** a checked column gets a coloured dot: **green** at 0, **yellow** above 0 and below 5, **red** at 5 or more. The Columns tab's **Quality** column shows the score (`1.5 / 5`) or "Not checked".
- **Hover:** hovering a checked column shows a `Popover` with the score, the check time, and each active issue (name, description, `+weight`, and attributes).
- **Cache:** opening a table loads its stored results once, and every Evaluate response is merged in, so results survive switching tables. A check that's already running isn't started twice.
- **Errors:** failures show a toast. If the user has no saved key, the toast says to set one in user settings → Open Router Key.

### Transforms (`explorer/transform.tsx`)
Fixes go through the [transform service](../services/transform/README.md), and each warehouse's change history is kept in `state/TransformContext.tsx`. **No SQL is ever shown.**

- **The toggle:** one master **Original / Virtual** `Segmented` toggle, always shown on the right of the tree's "Warehouses" header, switches both the tree and the sample.
  - **Greyed out** (Virtual disabled, with a tooltip saying to right-click a table → Fix) until some warehouse has a draft or an applied fix. When the last one is rolled back or reset, it greys out again and the Explorer shows the original.
  - **Virtual mode** shows the warehouse with its virtual tables: a fixed table appears as `<table>_virtual` **in place of** the original, and new tables appear as `<name>_virtual`.
  - **Virtual styling:**
    - a yellow **"Virtual"** tag in the tree header ("Warehouses") and in the table header of the data preview;
    - a yellow outline around both panels, in the theme's warning colour, so dark mode works (an outline doesn't change the layout);
    - no background tint.
  - **Selection:** the selected table follows the toggle (`movies` ↔ `movies_virtual`).
  - **Memory:** the toggle is remembered only for the visit.
- **Fix:** right-click a table (tree) or a column (Sample header or Columns row) → **Fix**, in the **Original** view only. The virtual view has no right-click menu: no Fix, and no Evaluate.
  - **When disabled:** while a fix runs, while a draft is pending, or when the original's issues are loaded and there are none (Evaluate first).
  - **While it runs:** a spinner shows next to the table, and a large spinner covers the whole data preview, saying what is being fixed ("Fixing movie.movies… this can take a few minutes.").
  - **When it finishes:** the draft is ready and the Explorer switches to **Virtual**.
- **The draft:**
  - a banner above the panels shows its summary with **Approve** and **Rollback**;
  - its tables in the tree have the same buttons, on the right edge of the row;
  - the tables of the most recently applied change get a **Rollback** button (also on the right), which undoes that change.
- **Reset and Export:** each warehouse node has them in Virtual mode, on the right edge of its row (tree titles fill the row width, set through the Tree's `styles.itemTitle`).
  - **Reset** asks for confirmation, then clears every virtual table, including a draft.
  - **Export** downloads the approved transforms as a **SQL script** or a **dbt project**.
- **Quality in the virtual view:** quality dots, the Quality column, and Evaluate are hidden, because data quality only checks original tables.
- **Errors:** failures show a toast. A missing key says to set one in user settings, and "no issues" says to Evaluate first.

## Tests
- `sign-in/tests/SignInView.test.tsx`: known and unknown email, form validation, no header or footer, client failure, the default-user helper text, and sign-in with the default email
- `landing/tests/LandingView.test.tsx`: the root README's first heading, repository links pointing at GitHub, and the old placeholder gone
- `explorer/tests/ExplorerView.test.tsx`:
  - tree: warehouses as top-level nodes with environment tags, the first opening automatically, lazy description loaded once, an unavailable warehouse with Retry, the empty state, a failed list, and a slow reply never showing under another warehouse
  - sample viewer: the prompt before selection, an auto-loaded sample with NULLs, pinned tabs (only the tab content scrolls), the sample size reloading, Reload, the Columns tab, switching tables, and a failed sample
  - layout: the 1/3 and 2/3 columns on desktop
  - mobile: the tree swapped for the viewer, a right swipe returning (with the table still selected), short, vertical, or leftward swipes ignored, the Back button, and no Back button on desktop

- `explorer/tests/ExplorerTransform.test.tsx`: the toggle (in the tree header, greyed out until a draft exists and again after the last rollback, starts on Original, the yellow Virtual tag and outline on the tree and table panels, removed in Original), Fix (disabled with no issues, the spinner, the preview spinner naming the table or column, the switch to Virtual with the selection following, disabled while a draft is pending, no Fix or Evaluate menu in Virtual), dots hidden in Virtual and no SQL in the page, Approve then Rollback from the tree (on the right of the table's row), Rollback from the banner, Reset and Export on the right of the warehouse row, Reset with its confirmation, and Export (refused before approval, then the dbt file)
- `status/tests/StatusView.test.tsx`: one line per service with a status dot, healthy and unavailable states, the toast, the warehouse, agent, data quality, and transform services and their dependencies, and the 5-second interval

Not Found is covered by the routing tests in `src/tests/router.test.tsx`.

## Dependencies
- `antd`
- `react-router` (`useNavigate`)
- Session context (`useSession`)
- `services/warehouse` (`WarehouseClient`, through `useServices`)
- `services/data-quality` and `state/QualityContext.tsx` (data quality in the Explorer)
- `services/transform` and `state/TransformContext.tsx` (transforms in the Explorer)
- `@ant-design/icons` (Explorer tree and toolbar icons)
