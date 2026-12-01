# User Settings Menu

The user settings shown in the header dropdown on desktop and in the hamburger drawer on mobile.

- `UserSettingsMenu.tsx` is the desktop trigger (a round user-icon button, labelled "User settings for <name>" for screen readers) and its `Dropdown`.
- `useSettingsMenu.tsx` builds the menu items and click handling. The drawer and the dropdown both use it, so they always match.

## Items

| Item | Behavior | Closes the menu? |
|---|---|---|
| Dark mode | Inline switch; saves the preference | No |
| Dev mode | Inline switch; saves the preference (shows or hides the Status tab) | No |
| Connections | Opens the [Connections view](../connections-modal/README.md) | Yes |
| Open Router Key | Opens the [Open Router key form](../open-ai-key-modal/README.md) | Yes |
| Sign out | Signs out and goes to `/sign-in` | Yes |

## Notes
- Each switch is display-only. A click on it bubbles up to the menu item, which flips the preference exactly once.
- The dropdown's open state is controlled: only trigger and outside clicks open or close it. Menu clicks close it only for the actions marked "Yes" above.
- A failed preference save shows an error message, and the switch keeps its old value.

## Dependencies
- `antd` (`Dropdown`, `Menu` items, `Switch`, `Button`, `App.useApp` for messages)
- `@ant-design/icons`
- `react-router` (`useNavigate`)
- Session context (`useSession`)
