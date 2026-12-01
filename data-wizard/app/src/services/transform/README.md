# Transform Service Client

The frontend's connection to the [transform service](../../../../services/transform/README.md). The UI depends only on the `TransformClient` interface in [types.ts](types.ts), so the HTTP client and the in-memory mock are interchangeable. **No SQL ever reaches the UI:** change sets carry a plain-language summary instead.

```mermaid
flowchart LR
  factory[createTransformClient] -- "PUBLIC_USE_MOCK_SERVICES=true" --> mock[createMockTransformClient]
  factory -- "otherwise" --> http[createHttpTransformClient]
  mock -- "virtualTablesFor" --> wmock[mock warehouse client]
  http --> svc["transform service :4005"]
  mock & http --> ctx[TransformContext] --> explorer[Explorer: Fix, toggle, Approve, Rollback, Reset, Export]
```

## Interface

| Method | Service call | Result |
|---|---|---|
| `checkHealth()` | `GET /transform/health` | `{status, database, usersService, warehouseService, dataQualityService, agentService}`. Never rejects: unreachable is `unavailable` with `unknown` dependencies. |
| `fix({warehouseConnectionId, schema, table, column?})` | `POST /transform/fix` | The draft `ChangeSet`. It waits for the agent, with no client-side timeout (the service stops at 180 s). |
| `getChanges(id)` | `GET /transform/changes/{id}` | `{draft, applied}`, with applied newest first |
| `approve(id)` | `POST /transform/changes/{id}/approve` | The applied `ChangeSet` |
| `rollback(id)` | `POST /transform/changes/{id}/rollback` | The discarded draft, or the rolled-back change set |
| `reset(id)` | `DELETE /transform/changes/{id}` | — |
| `exportTransforms(id, "sql" \| "dbt")` | `GET /transform/export/{id}?format=…` | `{fileName, content: Blob}`. The name comes from `Content-Disposition`. |

Failures reject with `TransformServiceError` (`status`, `code`, `message`). `code` is the service's code (e.g. `draft_pending`, `no_issues`, `agent_not_configured`, `nothing_to_export`), or `network_error`.

## Files

| File | Purpose |
|---|---|
| `types.ts` | `ChangeSet`, `ChangeHistory`, `FixTarget`, `ExportFile`, health, and the `TransformClient` interface |
| `errors.ts` | `TransformServiceError` |
| `http-transform-client.ts` | `createHttpTransformClient(baseUrl, fetch?)` |
| `mock-transform-client.ts` | `createMockTransformClient()`. See below. |
| `index.ts` | `createTransformClient(config)`: picks the mock or HTTP client |

**The mock:**
- **A fix** makes a draft that replaces the table with `<table>_virtual` (same columns, text trimmed and title-cased).
- **Rules:** approve, rollback (the draft, else the latest applied), reset, and "one draft at a time" follow the service.
- **Export** refuses until something is approved.
- **`virtualTablesFor(id)`** feeds the mock warehouse client's virtual view, and `isMockTransformClient` tells the two clients apart when wiring.
- **Test switches:** `delayMs`, `failNext`, and `exports`.

## Tests
- `tests/http-transform-client.test.ts`: paths and methods for every call, the rollback unwrap, `DELETE` for reset, the export file name and bytes, error codes, `network_error`, and health.
- `tests/mock-transform-client.test.ts`: draft → applied → rolled back, one draft at a time, nothing to export, reset, and the fixed rows.

The Explorer tests (`src/views/explorer/tests/ExplorerTransform.test.tsx`) and `src/state/tests/TransformContext.test.tsx` cover the UI and state on the mock.

## Dependencies
- `config.ts` (`PUBLIC_TRANSFORM_SERVICE_URL`, `PUBLIC_USE_MOCK_SERVICES`)
- `services/warehouse` (the mock reads the demo schemas and rows, and feeds the mock warehouse client)
