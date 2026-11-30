# Plan: Pagination for the Explorer Data Sample

- **Created:** 2026-11-29 20:28 PST
- **Status:** DRAFT
- **Source:** developer request ("add pagination to the data sample view"). Checked against `data-wizard/services/warehouse/SPEC.md`, `data-wizard/app/SPEC.md`, and root `SPEC.md`; none of them mention pagination yet.
- **Builds on:** `2026-11-29_1858_warehouse-service.md` (IMPLEMENTED)

---

## 1. High-Level Change Description

Today the sample viewer shows one block of up to `sampleLimit` rows (1–1000), and antd's Table pages through that block on the client. There's no way to see rows beyond the first block, and the page controls sit at the bottom of the scrolling area, so they scroll out of sight.

This plan makes the data view **page through the whole table on the server**:
- The warehouse service's `POST /warehouse/data` gains an `offset` and returns the table's total row count and the sort order it used.
- The Explorer gets a **pinned pagination bar** under the sample (page, page size, "1–25 of 271,116 rows"). Each page change fetches only that page.

```mermaid
sequenceDiagram
  participant V as SampleViewer
  participant C as WarehouseClient
  participant S as warehouse service
  participant DB as warehouse (Postgres)
  V->>C: sampleData({…, sampleLimit: pageSize, offset: (page-1)*pageSize})
  C->>S: POST /warehouse/data
  S->>DB: BEGIN READ ONLY
  S->>DB: catalog lookup (columns, primary key, relkind)
  S->>DB: SELECT … ORDER BY <stable order> LIMIT $1 OFFSET $2
  S->>DB: SELECT count(*) (short timeout; fallback: reltuples estimate)
  S-->>C: {rows, columns, offset, totalRows, totalRowsEstimated, orderBy}
  C-->>V: page of rows + total
  V->>V: render rows; pinned Pagination shows "x–y of N rows"
```

### API change (backward compatible)

`POST /warehouse/data`

| Field | In / out | Change |
|---|---|---|
| `sampleLimit` | in | Unchanged (1–1000, default 25). It now acts as the **page size**. |
| `offset` | in | **New**, optional. Integer from 0 to 100,000,000, default `0`. |
| `offset` | out | **New.** The offset actually used. |
| `totalRows` | out | **New.** Number of rows in the table. |
| `totalRowsEstimated` | out | **New.** `true` when `totalRows` is Postgres's planner estimate, not an exact count (decision 2). |
| `orderBy` | out | **New.** Column names the page is sorted by (empty when it's physical row order; see decision 1). |

Existing callers that send no `offset` get the same rows as today, now in a stable order.

### Key design decisions (please confirm)

1. **Stable order, so pages don't overlap or skip rows.** Postgres gives no fixed order without `ORDER BY`. The service orders by:
   - (a) the **primary key** columns, if the table has one;
   - (b) otherwise **`ctid`** (physical row order) for tables and materialized views. That's stable for the read-only demo data, but not guaranteed if rows are updated while paging. `orderBy` is then `[]`.
   - (c) otherwise, for views and foreign tables (no `ctid`), **every column in table order**.

   Identifiers come from the catalog and are quoted, the same as today.
2. **Total rows: an exact `count(*)`, with a fallback to an estimate.** The count runs with its own short timeout (`WAREHOUSE_COUNT_TIMEOUT_MS`, default 2000). If it times out, the service returns `pg_class.reltuples` with `totalRowsEstimated: true`, and the UI shows "about 271,000 rows". The alternatives are an exact count only (slow on huge tables, but simpler) or an estimate only (instant, but approximate even for small tables).
3. **Offset pagination (`LIMIT … OFFSET …`),** not keyset pagination. It's simple and lets you jump to any page. Deep pages get slower in proportion to the offset, which is fine for a POC. Keyset ("next page after key X") is the future upgrade if needed.
4. **The page-size picker replaces the "Sample size" input.** antd `Pagination` with `showSizeChanger` offers 25, 50, 100, 250, 500, and 1000 (the service's maximum), default 25. Reload stays.
5. **The pagination bar is pinned** at the bottom of the sample viewer, outside the scrolling area, with the same pattern as the pinned tabs. The Table itself gets `pagination={false}`. On mobile the bar uses antd's `simple` mode (‹ 3 / 10,845 ›).
6. **Changing the page size goes back to page 1.** Switching tables starts at page 1 (the viewer already remounts per table). Reload refetches the current page.
7. **Each page is its own request.** Pages aren't cached; going back to a page refetches it. Replies are tagged with (page, size, reload count), as samples are now, so a slow reply for an earlier page is never shown.

### Out of scope
Sorting by a clicked column, filtering, row-count caching, and keyset pagination. Data quality and transforms remain later plans.

### Dependencies
None new (antd `Pagination` is already available).

---

## 2. Change Implementation Checklist

**Warehouse service**
- [ ] Get approval for this plan, its decisions, and the test cases
- [ ] `openapi.yaml`: `offset` on `SampleRequest`; `offset`, `totalRows`, `totalRowsEstimated`, `orderBy` on `DataSample`
- [ ] Write the service tests **before** the code (§3)
- [ ] `types.ts` and `validation.ts`: `offset` (integer 0–100,000,000, default 0; `400` naming the field)
- [ ] `config.ts` and `.env.example`: `WAREHOUSE_COUNT_TIMEOUT_MS`
- [ ] `warehouse-gateway.ts`: `sample(address, ref, { limit, offset })` returns `{ columns, rows, totalRows, totalRowsEstimated, orderBy }`
- [ ] `sql-warehouse-gateway.ts`:
  - [ ] Extend the catalog lookup with relkind and primary-key columns
  - [ ] Build `ORDER BY` per decision 1
  - [ ] `LIMIT $1 OFFSET $2`
  - [ ] Count with `SET LOCAL statement_timeout` around it, using a savepoint so a count timeout doesn't abort the transaction; fall back to `reltuples`
- [ ] `handlers/data.ts`: pass the offset through and return the new fields
- [ ] Update the test fakes (`test/fakes.ts`)
- [ ] Service README: the data endpoint, pagination, ordering rules, the count fallback, the new env var
- [ ] Run lint, typecheck, unit tests, and integration tests

**App**
- [ ] `services/warehouse/types.ts`: `SampleRequest.offset?`; `DataSample` gains `offset`, `totalRows`, `totalRowsEstimated`, `orderBy`
- [ ] HTTP client: nothing changes (the body passes through); add a test that it sends `offset`
- [ ] Mock client: honour `offset`, return the totals; enlarge one fixture table (e.g. 60 generated rows) so the tests have several pages
- [ ] Write the Explorer pagination tests **before** the code
- [ ] `ExplorerView.tsx` `SampleViewer`: page and page-size state; a request key including both; `Table pagination={false}`; a pinned antd `Pagination` (`showSizeChanger`, `showTotal`, `simple` on mobile); remove the Sample size input
- [ ] Update READMEs: views (Explorer), the warehouse client
- [ ] Run the app's `bun run check`
- [ ] Manual check: Demo Warehouse → `olympic.athlete_events` (271k rows), checking page 2, the last page, page size 100, and Reload; then `movie.movies` (primary-key order) and a page on mobile

**Wrap-up**
- [ ] Update the warehouse service SPEC's data endpoint section if you want it there (your file)
- [ ] Mark the plan IMPLEMENTED

---

## 3. High-Level Test Change Description

| Suite | Where | Needs | Covers |
|---|---|---|---|
| Service unit | `services/warehouse/tests/unit/data.test.ts`, `config.test.ts`, `openapi.test.ts` | Nothing | `offset` validation and defaults, the new response fields passed through, the new env var, OpenAPI |
| Service integration | `services/warehouse/tests/integration/sql-warehouse-gateway.test.ts` | Postgres container | Real ordering, offsets, counts, and the estimate fallback against `demo-warehouse` |
| App client | `app/src/services/warehouse/tests/` | Nothing | `offset` sent; the mock paging over its fixtures |
| App Explorer | `app/src/views/explorer/tests/ExplorerView.test.tsx` | Nothing (mock) | Pinned pagination bar, page changes, page size, totals, stale pages, mobile simple mode |

### Proposed test cases (please confirm)

**Service unit**
1. `offset` defaults to `0`. Values `0` and `100000000` are accepted; `-1`, `1.5`, `"5"`, and `100000001` return `400` with `field: "offset"`.
2. The handler passes `{limit, offset}` to the gateway and returns `offset`, `totalRows`, `totalRowsEstimated`, and `orderBy` with the rows.
3. A missing or invalid `WAREHOUSE_COUNT_TIMEOUT_MS` throws an error naming it.
4. `openapi.yaml` documents the new fields (the existing route-match test still passes).

**Service integration (demo-warehouse)**
5. `movie.movies` (primary key `movie_id`): page 1 (limit 5, offset 0) and page 2 (offset 5) don't overlap, are in ascending `movie_id` order, and `orderBy` is `["movie_id"]`.
6. `olympic.athlete_events` (no primary key): pages come back in `ctid` order with `orderBy: []`, and pages 1–3 together equal one request for `limit 15`.
7. `totalRows` matches `count(*)` for `movie.links` and `olympic.noc_regions`, with `totalRowsEstimated: false`.
8. With a count timeout of 1 ms, `totalRows` is the `reltuples` estimate (> 0) with `totalRowsEstimated: true`, the rows still come back, and the transaction isn't aborted.
9. An offset past the end returns `rows: []` with the correct `totalRows`.
10. A view (created in a temporary schema, in a transaction that's rolled back, or checked through a fake) is ordered by all its columns. *(Implementation detail to settle: demo-warehouse has no views, and the tests must not modify it, so this may be a unit test of the ORDER BY builder instead.)*

**App client and mock**
11. The HTTP client sends `offset` in the POST body when given, and leaves it out when not.
12. The mock returns the right slice for `offset`/`sampleLimit`, reports `totalRows`, and returns `[]` past the end.

**App Explorer**
13. The pagination bar sits outside the scrolling area: it stays visible and isn't inside `.ant-tabs-body`.
14. The total reads "1–25 of 60 rows". When `totalRowsEstimated` is true it reads "about N rows".
15. Clicking page 2 requests `offset: 25` and shows rows 26–50.
16. Choosing page size 50 requests `sampleLimit: 50, offset: 0` and goes back to page 1.
17. Reload refetches the current page with the same offset.
18. A slow reply for page 2 never replaces page 3 when you move on quickly.
19. On mobile the bar uses simple mode.
20. Switching tables resets to page 1.

## 4. Test Edge Case Summary
- **Offset bounds:** 0, the maximum, negative, fractional, numeric string, past the end of the table.
- **Tables with zero rows:** "0 rows", no pages, an empty table.
- **Ordering:** primary key (single and composite), no primary key (`ctid`), views (all columns), mixed-case and quoted names.
- **Count timeout:** the estimate is used and the transaction survives (savepoint). An estimate of `-1` (never analyzed) is shown as unknown.
- **Last page:** a partial page, and the size changing while on the last page.
- **Stale replies:** rapid page clicks, a size change mid-load, switching tables mid-load.

## 5. Test Implementation Checklist
- [ ] Service: cases 1–4 (unit), 5–10 (integration; settle case 10's approach)
- [ ] App: cases 11–12 (client and mock), 13–20 (Explorer); remove the Sample size tests
- [ ] Larger mock fixture for paging
- [ ] Update test sections in the service README, the views README, and `test/README.md`

---

## 6. Spec Review

- **The warehouse service SPEC** defines `warehouse/data` with `schema`, `table`, and `sample-limit` only. This plan adds `offset` and the response fields, so the SPEC should eventually mention pagination (your file to edit).
- **The app SPEC** says 'A "View Data" button can be clicked to see a data sample'. The current view already loads the sample when a table is selected (approved earlier), and paging extends that.
- **No conflicts** with the root SPEC. The Data Quality phase (per-column checks in the Explorer) will need to say whether checks apply to the current page or the whole table; that's worth deciding in its own plan.
