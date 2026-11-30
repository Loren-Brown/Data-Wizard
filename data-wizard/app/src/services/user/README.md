# Users Service Integration

The frontend's connection to the [users service](../../../../services/users/README.md). The UI only depends on the `UserClient` interface in [types.ts](types.ts), so the HTTP client and the in-memory mock are interchangeable.

```mermaid
flowchart LR
  config[loadConfig] --> factory[createUserClient]
  factory -- "PUBLIC_USE_MOCK_SERVICES=false (default)" --> http[createHttpUserClient]
  factory -- "PUBLIC_USE_MOCK_SERVICES=true" --> mock[createMockUserClient]
  http -- fetch --> svc[users service :4001]
  mock --> session[SessionProvider]
  http --> session
```

## Interface: `UserClient`

| Method | Endpoint | Notes |
|---|---|---|
| `checkHealth()` | `GET /users/health` | Never rejects. An unreachable service returns `{status: "unavailable", database: "unknown"}`, ready for the Status screen. |
| `findByEmail(email)` | `GET /users/user/{email}` | Returns `{userId, firstName, lastName, email}`, or `null` on `404`. The email is URL-encoded. |
| `getPreferences(userId)` | `GET /users/app-preferences/{userId}` | Defaults if none stored; rejects for an unknown user. |
| `updatePreferences(userId, partial)` | `POST /users/app-preferences/{userId}` | Merges and returns the full preferences. |
| `listConnections(userId)` | `GET /users/connections/{userId}` | Unwraps `{connections}`. |
| `getConnection(id)` / `updateConnection(id, fields)` | `GET` / `PUT /users/connection/{id}` | `null` on `404`. |
| `createConnection(input)` | `POST /users/connection` | |
| `deleteConnection(id)` | `DELETE /users/connection/{id}` | `false` on `404`. |

Other failures reject with `UserServiceError`, which carries:
- `status`: the HTTP status, or `0` if the service is unreachable
- `code`: the service's error code, or `network_error`
- `field`: for validation errors, the field that failed

### Agent settings

| Method | Calls | Notes |
|---|---|---|
| `getAgentSettings(userId)` | `GET /users/agent-settings/{userId}` | `{model, hasApiKey, apiKeyHint, updatedAt}`; the key itself is never returned. |
| `saveAgentSettings(userId, {model, apiKey?})` | `PUT /users/agent-settings/{userId}` | A blank or missing `apiKey` is left out of the body, which keeps the saved key. |
| `removeAgentApiKey(userId)` | `DELETE /users/agent-settings/{userId}/api-key` | Keeps the model. |

The service stores the key encrypted. The app never calls the internal `/secret` endpoint. The mock keeps keys in memory and, like the service, only ever returns the hint.

## Implementations

| File | Purpose |
|---|---|
| `http-user-client.ts` | Real `fetch` calls to `PUBLIC_USER_SERVICE_URL`. `fetch` is injectable for tests. |
| `mock-user-client.ts` | In-memory, seeded, and behaves like the service. Each instance has its own copy of the data, which resets on page reload. Used by tests and when `PUBLIC_USE_MOCK_SERVICES=true`. |
| `default-user.ts` | `DEFAULT_USER_EMAIL`, the database's default user, shown on the sign-in page. |
| `index.ts` | `createUserClient(config)` picks the implementation. |

## Mock seed users

| userId | Email | Dark mode | Dev mode |
|---|---|---|---|
| `00000000-0000-4000-8000-000000000001` | loren.brown@data-wizard.demo (the database's default user) | on | off |
| `00000000-0000-4000-8000-0000000000a1` | analyst@data-wizard.demo | off | off |
| `00000000-0000-4000-8000-0000000000e1` | engineer@data-wizard.demo | off | on |

The analyst and engineer exist only in the mock; tests use them for the dev-mode-off and dev-mode-on cases.

## Tests
- `tests/http-user-client.test.ts`:
  - each method's HTTP method, URL and body, and email encoding
  - mapping `404` to `null` or `false`
  - `UserServiceError` for other errors and network failures
  - health results that never throw
  - response mapping
- `tests/mock-user-client.test.ts`: email matching, preference merges and defaults, connection CRUD, the default user matching the database seed, and isolation between instances

## Dependencies
None beyond TypeScript and the browser's `fetch`.
