# Data Quality Service Client

The app's connection to the [data quality service](../../../../services/dataQuality/README.md). Views reach it through `useServices().dataQualityClient`, and the Explorer through the quality cache (`state/QualityContext.tsx`).

> The data quality service is **not secure** (POC, no authentication). It's for local development only.

```mermaid
flowchart LR
  explorer[Explorer: right-click Evaluate] --> cache[QualityContext cache]
  cache --> client[DataQualityClient]
  client -- "POST /data-quality/evaluate/table|column" --> service[data quality service :4004]
  client -- "GET /data-quality/results/{id}?schema=&table=" --> service
  status[Status page] -- checkHealth --> client
```

## Interface (`types.ts`)

| Method | Calls | Notes |
|---|---|---|
| `evaluateTable({warehouseConnectionId, schema, table})` | `POST /data-quality/evaluate/table` | Waits for the result (the service times out after 120 s). |
| `evaluateColumn({…, column})` | `POST /data-quality/evaluate/column` | One column. |
| `getResults({warehouseConnectionId, schema, table})` | `GET /data-quality/results/{id}?schema=&table=` | Stored results; columns never checked are absent. |
| `checkHealth()` | `GET /data-quality/health` | Never rejects; unreachable gives `unavailable` with `unknown` dependencies. |

Failures reject with `DataQualityServiceError` (`errors.ts`), which carries `status` (`0` when unreachable), `code` (e.g. `agent_not_configured`, `evaluation_timeout`), and `message`.

A column's `status` is 0–5. The Explorer colours it **green** at 0, **yellow** above 0 and below 5, and **red** at 5 or more.

## Implementations

| File | Purpose |
|---|---|
| `http-data-quality-client.ts` | `fetch` to `PUBLIC_DATA_QUALITY_SERVICE_URL` (default `http://localhost:4004`); `fetch` is injectable for tests. No client-side timeout. |
| `mock-data-quality-client.ts` | In memory. Checks use the mock warehouse's columns and scripted issues (by default `movie.movies.genres` is yellow and `movie.ratings.rating` red), store results for `getResults`, and support `delayMs` and `failNext`. Used by tests and when `PUBLIC_USE_MOCK_SERVICES=true`. |
| `index.ts` | `createDataQualityClient(config)` picks the mock or HTTP client. |

## Tests
- `tests/http-data-quality-client.test.ts`: paths and bodies (with encoded schema and table), unwrapping, errors, network failures, and health never rejecting.
- `tests/mock-data-quality-client.test.ts`: stored results, the cap at 5, single-column checks, `failNext`.

## Dependencies
None beyond the app's own: the browser's `fetch`.
