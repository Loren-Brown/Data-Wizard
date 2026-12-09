# Open Router Key Form

A floating form (Ant Design `Modal`) for the user's **agent settings**: the model the agent (Gandolf) uses and the user's private API key. The agent service reaches models through **OpenRouter**, so the key is an OpenRouter key and the models are OpenRouter model IDs (e.g. `openai/gpt-5`). The menu item and the form title say "Open Router Key". It opens from **Open Router Key** in the user settings. (The folder and component keep their original `open-ai-key-modal` / `OpenAiKeyModal` names.)

## Behavior
- **Opening** loads the saved settings from the users service, with a spinner while it loads. If loading fails, an error appears with a **Retry** button.
- **Model** is an antd `Select` listing `AGENT_MODELS` (`agent-models.ts`): `anthropic/claude-opus-5.5`, `openai/gpt-5` (default), `openai/gpt-5-mini`, `openai/gpt-5-nano`. Each option shows a name and a one-line note. The saved model is preselected, or `DEFAULT_AGENT_MODEL` when nothing is saved.
- **Open Router key** is a password box. With no saved key it's required ("Paste an Open Router key"). With a saved key, the help text reads "A key ending in …abcd is saved. Leave blank to keep it…", and a blank box saves only the model.
- **Save** sends `{model, apiKey?}` to the users service, shows "Agent settings saved", and closes the form. On failure an inline error appears and the form stays open with the input intact.
- **Remove saved key** (shown only when a key is saved) deletes the key and keeps the model.
- **Cancel** closes the form without saving.

```mermaid
sequenceDiagram
  participant U as User
  participant M as OpenAiKeyModal
  participant C as UserClient
  participant S as users service
  U->>M: Open Router Key
  M->>C: getAgentSettings(userId)
  C->>S: GET /users/agent-settings/{userId}
  S-->>M: {model, hasApiKey, apiKeyHint}
  U->>M: Pick model, paste key, Save
  M->>C: saveAgentSettings(userId, {model, apiKey?})
  C->>S: PUT /users/agent-settings/{userId}
  S->>S: encrypt key (AES-256-GCM), store
  S-->>M: {model, hasApiKey: true, apiKeyHint}
  M-->>U: "Agent settings saved", close
```

## Storage
- The key is stored **encrypted by the users service** in the `agent_settings` table, and is never sent back to the app: the form only sees `hasApiKey` and the last 4 characters.
- The key is never kept in the browser. Earlier versions saved it in `localStorage` under `data-wizard.openAiKey.<userId>` (`legacyKeyStorageKey`). That copy is deleted the first time the user saves or removes a key; it isn't uploaded, so the user pastes the key once more.
- To change the model list, edit `agent-models.ts`. The users service accepts any well-formed model ID, so no service or database change is needed.

## Dependencies
- `antd` (`Modal`, `Form`, `Select`, `Input.Password`, `Alert`, `Button`, `Spin`, `Flex`, `Typography`, and `App.useApp` for messages)
- Services context (`useServices`, for the `UserClient`)
- Session context (`useSession`, for the signed-in `userId`)
