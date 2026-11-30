# Agent Service Client

The app's connection to the [agent service](../../../../services/agent/README.md) (Gandolf). **Health check only for now**; chat comes in a later plan. Views reach it through `useServices().agentClient`.

```mermaid
flowchart LR
  status[Status page<br/>MONITORED_SERVICES] --> client[AgentClient.checkHealth]
  client -- "GET /agent/health" --> service[agent service :4003]
```

## Interface (`types.ts`)

| Method | Calls | Returns |
|---|---|---|
| `checkHealth()` | `GET /agent/health` | `{status: "ok" \| "unavailable", usersService, warehouseService}`, where each dependency is `ok`, `unreachable`, or `unknown`. **Never rejects:** an unreachable service, an unexpected status, or an unexpected body gives `unavailable` with both dependencies `unknown`. |

The Status page shows it as **Agent service**, with "Users service" and "Warehouse service" dependencies (`services/health/monitored-services.ts`).

## Implementations

| File | Purpose |
|---|---|
| `http-agent-client.ts` | `fetch` to `PUBLIC_AGENT_SERVICE_URL` (default `http://localhost:4003`). `fetch` is injectable for tests. Accepts `200` and `503` bodies (the service answers `503` when a dependency is down). |
| `mock-agent-client.ts` | Always healthy. Used by tests and when `PUBLIC_USE_MOCK_SERVICES=true`. |
| `index.ts` | `createAgentClient(config)` picks the mock or HTTP client. |

## Tests
- `tests/http-agent-client.test.ts`: the URL (a trailing slash on the base URL is ignored), `200` and `503` results, and never rejecting (offline, a `500`, a body with missing fields).
- `tests/mock-agent-client.test.ts`: the mock is healthy.

## Dependencies
None beyond the app's own: the browser's `fetch`.
