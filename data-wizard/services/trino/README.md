# services/trino

CRUD for transform SQL functions and views, executed through the Trino container
([`../../trino`](../../trino)). Transforms live in the `memory` catalog; source data is read
from the `warehouse` catalog.

## Status
Stub: health route and client factory only.

## Configuration (`.env`)
| Variable | Default |
| --- | --- |
| `PORT` | `4002` |
| `TRINO_URL` | `http://localhost:8080` |
| `TRINO_USER` | `data-wizard` |
| `TRINO_CATALOG` | `memory` |
| `TRINO_SCHEMA` | `default` |

## API
| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `200` ok, or `503` degraded with a `trino` error when the Trino container is down or starting |

## Modules
- `src/config.ts`: `loadConfig(env)`.
- `src/client.ts`: `createTrinoClient(config)` returns a `trino-client` `Trino` instance (no connection until a query runs).
- `src/app.ts`: `createApp(config)`; `src/index.ts` starts the server.

## Tests
`bun test` (see [../plan.md](../plan.md)).
