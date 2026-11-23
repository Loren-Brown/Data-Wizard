# services/agent

LLM agent service. Talks to OpenRouter through the OpenAI SDK (Bring Your Own Agent: swap
`OPENROUTER_BASE_URL`/`OPENROUTER_MODEL` for any OpenAI-compatible endpoint).

## Status
Stub: health route and client factory only.

## Configuration (`.env`)
| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `4001` | |
| `OPENROUTER_API_KEY` | (empty) | Required before calling `createLlmClient`. |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | Any OpenAI-compatible base URL. |
| `OPENROUTER_MODEL` | `openai/gpt-4o-mini` | |

## API
| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `200 {"status":"ok","service":"agent","dependencies":{}}` |

## Modules
- `src/config.ts`: `loadConfig(env)` (zod-validated).
- `src/client.ts`: `createLlmClient(config)` returns an `OpenAI` client; throws if no API key.
- `src/app.ts`: `createApp(config)`; `src/index.ts` starts the server.

## Tests
`bun test` (see [../plan.md](../plan.md)).
