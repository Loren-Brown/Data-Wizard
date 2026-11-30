# Service Health

Background health polling for the dev-only **Status** page (`views/status/StatusView.tsx`).

| File | Purpose |
|---|---|
| `types.ts` | The generic `ServiceHealth`: `{status: "ok" \| "unavailable", dependencies: [{name, state}]}`, where `state` is `ok`, `unreachable`, or `unknown`. |
| `monitored-services.ts` | `MONITORED_SERVICES`: the services the Status page shows, in display order: the **users service** (dependency "Database") the **warehouse service** (dependency "Users service"), the **agent service** (dependencies "Users service" and "Warehouse service"), and the **data quality service** (dependencies "Database", "Users service", "Warehouse service", and "Agent service"). Each entry has a `key`, a `name`, a `description` (shown on hover), and a `check(clients)` function. `check` calls the client's own `checkHealth()`, adapts the result to `ServiceHealth`, and never rejects. |
| `useServiceHealth.ts` | `useServiceHealth(intervalMs = HEALTH_POLL_INTERVAL_MS)`: checks every service at once on mount, then every 5 seconds until unmount. It returns one `ServiceStatus` per service: `state` (`checking` / `ok` / `unavailable`), `dependencies`, and `checkedAt`. `describeDependencies()` formats the dependencies for the toast. |
| `../ServicesContext.tsx` | `ServicesProvider` / `useServices()`: give the hook (and future views) the injected clients. |

```mermaid
sequenceDiagram
  participant V as StatusView
  participant H as useServiceHealth
  participant C as client.checkHealth() (users, warehouse, agent)
  participant S as /users/health, /warehouse/health, /agent/health
  V->>H: mount
  loop every 5 s (and immediately)
    H->>C: check (adapted by MONITORED_SERVICES)
    C->>S: GET
    S-->>C: 200 ok / 503 / unreachable
    C-->>H: {status, dependencies}
    H-->>V: statuses
    H->>H: toast (top right) if a service just became unavailable
  end
```

**Toasts:** a top-right error notification appears when a service's state changes to `unavailable`, including on the first check. It doesn't repeat while the service stays down, and appears again if the service recovers and then fails again. A round of checks is skipped if the previous one is still running.

**Adding a service:** give its client a `checkHealth()` that never rejects, add the client to `ServiceClients` in `ServicesContext.tsx`, and add an entry to `MONITORED_SERVICES` that maps its health to `{status, dependencies}`.

## Tests
- `tests/useServiceHealth.test.tsx`: the immediate check plus interval polling, stopping on unmount, one toast per outage, a new toast after recovery and a second failure, no toast while healthy, and the toast's dependency text
- `../../views/status/tests/StatusView.test.tsx`:
  - one line per service, starting with its status dot
  - healthy and unavailable states, with a green or red dot
  - the toast
  - the warehouse service line with its "Users service" dependency, and a warehouse outage toasting once while the users service stays healthy
  - the agent service line with its two dependencies, and an agent outage toasting once while the warehouse service stays healthy
  - the 5-second interval

## Dependencies
- `antd` (`App.useApp().notification`)
- `services/user` (`UserClient.checkHealth`)
- `services/warehouse` (`WarehouseClient.checkHealth`)
- `services/agent` (`AgentClient.checkHealth`)
- `services/data-quality` (`DataQualityClient.checkHealth`)
