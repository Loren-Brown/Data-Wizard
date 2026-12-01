# Warehouse Service Integration

The frontend's connection to the [warehouse service](../../../../services/warehouse/README.md). The UI only depends on the `WarehouseClient` interface in [types.ts](types.ts), so the HTTP client and the in-memory mock are interchangeable.

```mermaid
flowchart LR
  config[loadConfig] --> factory[createWarehouseClient]
  factory -- "PUBLIC_USE_MOCK_SERVICES=false (default)" --> http[createHttpWarehouseClient]
  factory -- "PUBLIC_USE_MOCK_SERVICES=true" --> mock[createMockWarehouseClient]
  http -- fetch --> svc[warehouse service :4002]
  http --> ctx[ServicesContext]
  mock --> ctx
  ctx --> explorer[ExplorerView]
  ctx --> status[Status page]
```

## Interface: `WarehouseClient`

| Method | Endpoint | Notes |
|---|---|---|
| `checkHealth()` | `GET /warehouse/health` | Never rejects. An unreachable service returns `{status: "unavailable", usersService: "unknown"}`. |
| `listWarehouses(userId)` | `GET /warehouse/{userId}` | Unwraps `{warehouses}`: `{warehouseConnectionId, name, environment}[]` |
| `describeWarehouse(id, view?)` | `GET /warehouse/description/{id}` (`?view=virtual` for the virtual warehouse) | `{…warehouse, schemas: [{name, tables: [{name, kind, columns, origin?, virtualOf?}]}]}`. In the virtual view, every table has `origin` (`original`, `virtual`, or `draft`) and `virtualOf` (the replaced original, or `null`). |
| `sampleData({warehouseConnectionId, schema, table, sampleLimit?, view?})` | `POST /warehouse/data` | `{…request, columns, rows}`. `bigint` and `numeric` values are strings; NULL is `null`. With `view: "virtual"`, a `<table>_virtual` table returns its virtual rows. |

Failures reject with `WarehouseServiceError`, which carries:
- `status`: the HTTP status, or `0` if the service is unreachable
- `code`: the service's error code (e.g. `warehouse_unavailable`, `warehouse_not_supported`, `not_found`), or `network_error`
- `message`: the service's message, safe to show (it never contains connection addresses)
- `field`: for validation errors, the failing field

## Files

| File | Purpose |
|---|---|
| `types.ts` | `WarehouseClient` and the API types |
| `http-warehouse-client.ts` | `createHttpWarehouseClient(baseUrl, fetch?)` and `WarehouseServiceError` |
| `mock-warehouse-client.ts` | `createMockWarehouseClient(warehousesByUser?, virtualTablesFor?)`. `virtualTablesFor` (normally the mock transform client's) supplies the virtual tables laid over the demo schemas in `view: "virtual"`, as the service does. By default Loren gets `DEMO_WAREHOUSE` (the same id as the mock users client's demo connection) and the other mock users get none. Every warehouse serves `DEMO_SCHEMAS` (`movie.movies`, `movie.ratings`) and `DEMO_ROWS`. Unknown users, connections, and tables reject with `404`. |
| `index.ts` | `createWarehouseClient(config)`: picks the mock or HTTP client |

## Tests
- `tests/http-warehouse-client.test.ts`: the method, URL, and JSON body for each call; error replies mapped to `WarehouseServiceError` with status, code, and field; network failures as `network_error`; `checkHealth` on 200, 503, offline, and garbage replies, never rejecting
- `tests/mock-warehouse-client.test.ts`: default warehouses per user, unknown user, description, sample limit and default, unknown table or connection, copies of returned data, and the virtual view (overlay, virtual rows, a replaced original not found)

## Dependencies
- `services/user` (the `Environment` type and the mock seed users)
- The global `fetch`
