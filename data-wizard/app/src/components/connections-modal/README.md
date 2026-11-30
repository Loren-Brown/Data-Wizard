# Connections

A floating view (Ant Design `Modal`) for the signed-in user's warehouse connections, backed by the [users service](../../../../services/users/README.md). It opens from **Connections** in the user settings menu, in both the desktop dropdown and the mobile drawer.

## Behavior
- **List** (always the first screen):
  - Shows each connection's name, environment tag and address.
  - A **+ Add** button sits above the list.
  - States: a spinner while loading, "No connections yet" when empty, and "Could not load connections." with a **Retry** button on failure.
- **Selecting a connection** swaps to an edit form, prefilled. **Save** updates the connection, **Cancel** returns to the list without saving, and **Delete** asks for confirmation first.
- **+ Add** opens an empty form. The environment defaults to `developer`; the choices are `demo`, `developer`, `test` and `production`.
- **Validation:**
  - Name and address are required.
  - If the service rejects a field (`validation_failed` with a `field`), its message is shown on that field.
  - Any other failure shows "Could not save the connection. Try again." and keeps the form.
- After a save or delete, it shows a confirmation, returns to the list, and reloads it.
- Closing the view and opening it again always starts at the list, with fresh data.

```mermaid
stateDiagram-v2
  [*] --> List: open (load)
  List --> Create: + Add
  List --> Edit: select connection
  Create --> List: Save (createConnection) / Cancel
  Edit --> List: Save (updateConnection) / Delete (deleteConnection) / Cancel
  List --> [*]: close
  Edit --> [*]: close (reopens at List)
```

## Data
- **Client:** `useServices().userClient`, the same `UserClient` the rest of the app uses (HTTP, or the mock in tests).
- **Calls:** `listConnections(userId)`, `createConnection({userId, name, environment, address})`, `updateConnection(id, fields)` and `deleteConnection(id)`.
- **Loading:** happens in an effect when the view opens. Reloads after a save, a delete or Retry are triggered by a counter, and a response that arrives after the view closed is ignored.

## Tests
`tests/ConnectionsModal.test.tsx` (13 tests):
- **Opening:** the menu item is enabled and opens the view
- **List:** loading from the service, the empty state, and a load failure followed by Retry
- **Add:** with the default environment, changing the environment, required-field validation, a service field error, and a generic save error
- **Edit:** a prefilled form that saves, Cancel, Delete with confirmation, and reopening at the list

## Dependencies
- `antd` (`Modal`, `List`, `Form`, `Input`, `Select`, `Popconfirm`, `Tag`, `Empty`, `Alert`, `Spin`)
- `@ant-design/icons` (`PlusOutlined`)
- `services/ServicesContext` and `services/user` (`UserClient`, `UserServiceError`)
- Session context (the signed-in `userId`)
