# Views

One folder per page. Each view uses Ant Design components only.

| View | Folder | Route | Summary |
|---|---|---|---|
| Sign In | `sign-in/` | `/sign-in` | Full-page card with Email and Password. Looks up the user by email; the password is ignored. Shows "No user found for that email." for an unknown email and "Sign-in failed. Try again." for other errors. In mock mode, lists the demo accounts. |
| Landing | `landing/` | `/` | Project description and an "App tour" card with a video placeholder. |
| Explorer | `explorer/` | `/explorer` | Placeholder until the Warehouse Service exists. |
| Status | `status/` | `/status` | Dev-mode-only placeholder until the services expose health endpoints. |
| Not Found | `not-found/` | `*` | 404 result with a "Back home" button. |

Sign In and Not Found render without the app header and footer. The others render inside [AppLayout](../layout/README.md).

## Tests
- `sign-in/tests/SignInView.test.tsx`: known and unknown email, form validation, no header or footer, client failure
- `landing/tests/LandingView.test.tsx`: description and video placeholder

Explorer, Status and Not Found are covered by the routing tests in `src/tests/router.test.tsx`.

## Dependencies
- `antd`
- `react-router` (`useNavigate`)
- Session context (`useSession`)
