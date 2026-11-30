# Views

One folder per page. Each view uses Ant Design components only.

| View | Folder | Route | Summary |
|---|---|---|---|
| Sign In | `sign-in/` | `/sign-in` | Full-page card with Email and Password. Looks the user up by email through the users service (the `data-wizard` database); the password is ignored. Shows "No user found for that email." for an unknown email and "Sign-in failed. Try again." for other errors, including the service being down. The helper text shows the default user, `loren.brown@data-wizard.demo`. |
| Landing | `landing/` | `/` | Project description and an "App tour" card with a video placeholder. |
| Explorer | `explorer/` | `/explorer` | Placeholder until the Warehouse Service exists. |
| Status | `status/` | `/status` | Dev mode only. One line per backend service (currently the users service): a coloured status dot (green healthy, red unavailable, blue checking), then the name, state, database state, and last check time. Re-checked every 5 seconds; a top-right toast appears when a service becomes unavailable. See [service health](../services/health/README.md). |
| Not Found | `not-found/` | `*` | 404 result with a "Back home" button. |

Sign In and Not Found render without the app header and footer. The others render inside [AppLayout](../layout/README.md).

## Tests
- `sign-in/tests/SignInView.test.tsx`: known and unknown email, form validation, no header or footer, client failure, the default-user helper text, and sign-in with the default email
- `landing/tests/LandingView.test.tsx`: description and video placeholder

- `status/tests/StatusView.test.tsx`: one line per service with a status dot, healthy and unavailable states, the toast, and the 5-second interval

Explorer and Not Found are covered by the routing tests in `src/tests/router.test.tsx`.

## Dependencies
- `antd`
- `react-router` (`useNavigate`)
- Session context (`useSession`)
