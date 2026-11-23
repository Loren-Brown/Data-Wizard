# services/data-quality

Evaluates data quality (nulls, duplicates, type conformance, ranges) for source tables in the
`warehouse` catalog and transformed outputs in the `memory` catalog, via Trino.

## Status
Stub: health route and client factory only.

## Configuration (`.env`)
| Variable | Default |
| --- | --- |
| `PORT` | `4005` |
| `TRINO_URL` | `http://localhost:8080` |
| `TRINO_USER` | `data-wizard` |
| `TRINO_CATALOG` | `warehouse` |

## API
| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `200` ok, or `503` degraded with a `trino` error when the Trino container is down or starting |

## Modules
- `src/config.ts`: `loadConfig(env)`.
- `src/client.ts`: `createTrinoClient(config)` (no connection until a query runs).
- `src/app.ts`: `createApp(config)`; `src/index.ts` starts the server.

## Tests
`bun test` (see [../plan.md](../plan.md)).
