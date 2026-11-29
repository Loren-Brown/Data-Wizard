# API Key Form

A floating form (Ant Design `Modal`) for pasting a private API key. It opens from **Open API Key** in the user settings.

## Behavior
- A large multi-line text box keeps pasted keys exactly as entered, line breaks included.
- **Save** validates the box (it can't be empty or whitespace), then calls `saveApiKey` on the session, which forwards to the `UserClient`. On success the form shows "API key saved", clears and closes.
- If saving fails, an inline error appears and the form stays open with the text intact.
- **Cancel** closes the form without saving and clears it.

```mermaid
sequenceDiagram
  participant U as User
  participant M as ApiKeyModal
  participant S as Session
  participant C as UserClient
  U->>M: Paste key, Save
  M->>M: Validate (required)
  M->>S: saveApiKey(key)
  S->>C: saveApiKey(userId, key)
  C-->>S: ok / error
  S-->>M: ok / error
  M-->>U: "API key saved" + close, or inline error
```

## Storage
For now the mock client keeps the key in memory only. It is never written to browser storage, so it is lost on refresh. When the User Service exists, the same call will store it there.

## Dependencies
- `antd` (`Modal`, `Form`, `Input.TextArea`, `Alert`, `App.useApp` for messages)
- Session context (`useSession`)
