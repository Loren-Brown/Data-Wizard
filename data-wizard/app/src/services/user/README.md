# User Service Integration

The frontend's connection to the User Service. The UI only depends on the `UserClient` interface in [types.ts](types.ts), so the mock and the real HTTP client are interchangeable.

```mermaid
flowchart LR
  config[loadConfig] --> factory[createUserClient]
  factory -- PUBLIC_USE_MOCK_SERVICES != false --> mock[createMockUserClient]
  factory -- PUBLIC_USE_MOCK_SERVICES = false --> http[createHttpUserClient]
  mock --> session[SessionProvider]
  http --> session
```

## Interface: `UserClient`

| Method | Purpose |
|---|---|
| `findByEmail(email)` | Finds a user by email, ignoring case and surrounding whitespace. Returns `null` if there is no match. |
| `getUser(id)` | Fetches a user by id. Returns `null` if the id is unknown. |
| `updatePreferences(id, partial)` | Saves dark mode and/or dev mode and returns the updated user. Rejects for an unknown user. |
| `saveApiKey(id, key)` | Saves the user's private API key. Rejects for an unknown user. |

## Implementations

| File | Status |
|---|---|
| `mock-user-client.ts` | In-memory and seeded. Each instance has its own copy of the data, which resets on page reload. API keys are kept in memory only. `getStoredApiKey` exists for tests. |
| `http-user-client.ts` | Stub. Every method rejects with `UserServiceUnavailableError` until the User Service SPEC defines its routes. |
| `index.ts` | `createUserClient(config)` picks the implementation from configuration. |

## Seed users

| Id | Email | Dark mode | Dev mode |
|---|---|---|---|
| `u-analyst` | analyst@datawizard.dev | off | off |
| `u-engineer` | engineer@datawizard.dev | off | on |
| `u-admin` | admin@datawizard.dev | on | on |

Reuse these ids when seeding the `users` database.

## Tests
`tests/mock-user-client.test.ts`: email matching, unknown emails, saving preferences, saving the API key, unknown-user rejections, and isolation between instances.

## Dependencies
None beyond TypeScript.
