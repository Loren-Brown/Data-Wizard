# Open AI Key Form

A floating form (Ant Design `Modal`) for pasting a private OpenAI API key. It opens from **Open AI Key** in the user settings.

## Behavior
- A large multi-line text box keeps pasted keys exactly as entered, line breaks included.
- **Save** checks the box isn't empty or whitespace, then saves the key **in this browser only** (`localStorage`, one key per user). On success it shows "Open AI key saved", then clears and closes the form.
- If browser storage is unavailable (blocked site data, or storage full), an inline error appears and the form stays open with the text intact.
- **Cancel** closes the form without saving and clears it.

```mermaid
sequenceDiagram
  participant U as User
  participant M as OpenAiKeyModal
  participant S as open-ai-key-storage
  participant L as localStorage
  U->>M: Paste key, Save
  M->>M: Validate (required)
  M->>S: saveOpenAiKey(userId, key)
  S->>L: setItem("data-wizard.openAiKey.<userId>", key)
  L-->>S: ok / throws
  S-->>M: ok / OpenAiKeyStorageError
  M-->>U: "Open AI key saved" + close, or inline error
```

## Storage
- The key lives in `localStorage` under `data-wizard.openAiKey.<userId>`.
- It stays after sign-out and a refresh, and is separate for each user on the same browser.
- It's **never sent to the Data Wizard services**; the users service has no token endpoint.
- `readOpenAiKey(userId)` in `state/open-ai-key-storage.ts` reads it back for the future agent integration.

## Dependencies
- `antd` (`Modal`, `Form`, `Input.TextArea`, `Alert`, and `App.useApp` for messages)
- Session context (`useSession`, for the signed-in `userId`)
- `state/open-ai-key-storage.ts`
