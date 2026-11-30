# Service Health

Background health polling for the dev-only **Status** page (`views/status/StatusView.tsx`).

| File | Purpose |
|---|---|
| `monitored-services.ts` | `MONITORED_SERVICES`: the services the Status page shows, in display order. Each entry has a `key`, a `name`, a `description` (shown on hover), and a `check(clients)` function that returns `{status, database}` and never rejects. |
| `useServiceHealth.ts` | `useServiceHealth(intervalMs = HEALTH_POLL_INTERVAL_MS)`: checks every service at once on mount, then every 5 seconds until unmount. It returns one `ServiceStatus` per service: `state` (`checking` / `ok` / `unavailable`), `database`, and `checkedAt`. |
| `../ServicesContext.tsx` | `ServicesProvider` / `useServices()`: give the hook (and future views) the injected clients. |

```mermaid
sequenceDiagram
  participant V as StatusView
  participant H as useServiceHealth
  participant C as userClient.checkHealth()
  participant S as users service /users/health
  V->>H: mount
  loop every 5 s (and immediately)
    H->>C: check
    C->>S: GET
    S-->>C: 200 ok / 503 / unreachable
    C-->>H: {status, database}
    H-->>V: statuses
    H->>H: toast (top right) if a service just became unavailable
  end
```

**Toasts:** a top-right error notification appears when a service's state changes to `unavailable`, including on the first check. It doesn't repeat while the service stays down, and appears again if the service recovers and then fails again. A round of checks is skipped if the previous one is still running.

**Adding a service:** give its client a `checkHealth()` that never rejects, add the client to `ServiceClients` in `ServicesContext.tsx`, and add an entry to `MONITORED_SERVICES`.

## Tests
- `tests/useServiceHealth.test.tsx`: the immediate check plus interval polling, stopping on unmount, one toast per outage, a new toast after recovery and a second failure, and no toast while healthy
- `../../views/status/tests/StatusView.test.tsx`:
  - one line per service, starting with its status dot
  - healthy and unavailable states, with a green or red dot
  - the toast
  - the 5-second interval

## Dependencies
- `antd` (`App.useApp().notification`)
- `services/user` (`UserClient.checkHealth`)
