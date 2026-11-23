# services/common (`@data-wizard/service-common`)

Shared building blocks for every Data Wizard service, so each service stays a thin stub.

## Interface
| Export | Purpose |
| --- | --- |
| `createServiceApp(name, { configure?, checks?, checkTimeoutMs? })` | Express app with JSON body parsing, `GET /health` (runs `checks`), the `configure` hook for routes, and a JSON 404 fallback. |
| `trinoCheck(trinoUrl)` | Health check that passes when `GET <trinoUrl>/v1/info` responds and Trino is not `starting`. |
| `buildHealthReport(name, checks, timeoutMs)` | Runs checks in parallel with a timeout and builds the health body. |
| `parseConfig(schema, defaultPort, env?)` | Validate env with a zod object schema extended with a coerced `PORT`. Throws `Invalid service config: ...` on failure. |
| `startService(app, name, port)` | Listen and log the URL. |
| `withServer(app, fn)` | Test helper: serve on an ephemeral port while `fn(url)` runs. |
| `Express` (type) | Re-exported so services don't depend on `express` directly. |
| `@data-wizard/service-common/testing` | `withFakeTrino(starting, fn)` and `UNREACHABLE_URL` test helpers. |

## Health contract
- All checks pass: `200 {"status":"ok","service","dependencies":{"<name>":{"status":"ok","latencyMs"}}}`.
- Any check fails or exceeds `checkTimeoutMs` (default 2000): `503 {"status":"degraded","service","dependencies":{"<name>":{"status":"down","error"}}}`.
- No checks: `200 {"status":"ok","service","dependencies":{}}`.

Unknown routes return `404 {"error":"Not Found"}`.

## Tests
`bun test` (see [../plan.md](../plan.md)).
