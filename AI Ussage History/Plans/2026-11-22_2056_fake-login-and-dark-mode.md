---
name: Fake login and dark mode
created: 2026-11-22T20:56:00-08:00
status: implemented
source: ~/.cursor/plans/fake_login_and_dark_mode_bdf2e0d6.plan.md
overview: Add a fake login screen that always signs in as Loren Brown and keeps the session in localStorage. Add a top-right user icon with a Dark Mode switch and Logout, and back the switch with new endpoints in the users service that read and update the dark-mode preference.
decisions:
  - "User icon: antd Avatar with UserOutlined; adds @ant-design/icons (approved by dev)"
  - "Session: persisted in localStorage; Logout clears it (approved by dev)"
---

# Fake login, user menu, and dark-mode preference

## Flow
```mermaid
flowchart LR
  loginPage["/login (prefilled form)"] -->|"submit: any input"| session["Session: email saved in localStorage"]
  session --> home["/ Home: Welcome, Loren Brown"]
  session -->|"GET /api/user/users/:email"| userSvc[services/user]
  userMenu["User icon menu"] -->|"Dark Mode switch"| prefs["PUT /api/user/users/:email/preferences"]
  prefs --> userSvc
  userSvc --> usersDb[("users database")]
  userMenu -->|Logout| loginPage
```

## 1. Users service: dark-mode preference (tests first)
In `data-wizard/services/user/src/routes.ts`, add:
- `GET /users/:email/preferences` returns `200 {darkMode}`, `404 {"error":"User not found"}`, or `503` if the database is unavailable.
- `PUT /users/:email/preferences` takes the body `{darkMode: boolean}`, validated with zod (already a dependency).
  - Runs `UPDATE users SET dark_mode = $1 WHERE email = $2 RETURNING dark_mode`.
  - Returns `200 {darkMode}`, `400` for an invalid body, `404` for an unknown email, or `503` on a database error.

`express.json()` is already enabled in `services/common/src/index.ts`. Update the user service README's API table and `services/plan.md`.

## 2. App: session, login, routing (tests first)
- **Session context:** a new `src/session.tsx` with `SessionProvider` and `useSession()`.
  - `login()` always stores `redacted@gmail.com` under the localStorage key `dw.session.email`, whatever was typed.
  - `logout()` clears that key.
  - On load, the provider restores the email from localStorage and fetches the user with `GET /api/user/users/:email`.
  - `setDarkMode(value)` updates the theme immediately, then calls the new `PUT` endpoint. If the call fails, it switches back and shows an antd `message.error`.
- **API helpers:** in `src/api.ts`, widen the `getJson` helper to take any service prefix, and add `fetchUser(email)` and `updatePreferences(email, {darkMode})`.
- **Login page:** a new `src/pages/LoginPage.tsx`.
  - A full-screen centered antd `Card` containing a `Form` with Email and Password fields (`Input.Password`).
  - Prefilled through `initialValues={{ email: "redacted@gmail.com", password: "password" }}`.
  - Submitting calls `login()` and then goes to `/`.
- **Routing:** in `src/App.tsx`, `/login` renders without the header.
  - Every other route requires a session; without one it redirects to `/login` with `<Navigate>`.
  - Visiting `/login` while logged in redirects to `/`.
- **Theme:** the root `ConfigProvider` moves from `src/main.tsx` into the session-aware root, using `algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm`.
- **Home:** `src/pages/HomePage.tsx` shows "Welcome, Loren Brown" using the session user's name.

## 3. App: user menu in the header
- **Icon:** at the right end of the header, an antd `Avatar` showing `UserOutlined` from `@ant-design/icons`. It is the trigger for an antd `Dropdown` (`trigger={["click"]}`) and has `aria-label="User menu"`.
- **Menu items:**
  - A "Dark Mode" row with an antd `Switch` bound to `session.darkMode`. The menu stays open while toggling.
  - A "Logout" item that calls `logout()` and goes to `/login`.

## 4. Dependency
Add `@ant-design/icons` to `data-wizard/app`, pinned to the range antd 6.7.1 already installs, and add its entry to `DEPENDENCIES.md`.

## Test cases (approved)
**services/user**
- `GET /users/:email/preferences` returns `{darkMode: true}` for Loren, and `404` for an unknown email.
- `PUT /users/:email/preferences` with `{darkMode: false}` returns `{darkMode: false}` and passes `[false, email]` as query parameters.
- `PUT` returns `400` when `darkMode` is missing or not a boolean, `404` for an unknown email, and `503` when the query fails.

**app: session**
- `login()` stores `redacted@gmail.com` even when another email was typed, and `logout()` clears it.
- A stored session is restored on reload, and the user is loaded from the user service.
- `setDarkMode` sends a `PUT` and updates the state. When the `PUT` fails, it switches back.

**app: login and routing**
- The login form is prefilled with `redacted@gmail.com` and `password`.
- Submitting with any other values lands on Home showing "Loren Brown".
- An unauthenticated visit to `/warehouse` shows the login page. An authenticated visit to `/login` goes to Home.

**app: user menu**
- Clicking the user icon opens a menu containing a Dark Mode switch and Logout.
- Toggling the Dark Mode switch sends `PUT {darkMode}` and flips the switch's state.
- Logout returns to the login screen and clears localStorage.

**Existing tests:** seed a logged-in session in `beforeEach`; `test/fetch-mock.ts` gains user-service routes.
