/** Tests for SessionProvider and useSession (plan cases 4–9 and edge cases). */
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { useEffect } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { SessionProvider, useSession, type SessionValue } from "../SessionContext.tsx";
import { UnknownUserError } from "../errors.ts";
import { LEGACY_SESSION_STORAGE_KEY, SESSION_STORAGE_KEY } from "../session-storage.ts";
import { createMockUserClient } from "../../services/user/mock-user-client.ts";
import type { UserClient } from "../../services/user/types.ts";
import { ANALYST, captureRejection, LOREN, withUnavailableStorage } from "../../../tests/helpers/helpers.tsx";

/** Latest context value, captured after each render so tests can call actions. */
let session: SessionValue | undefined;

/**
 * Stores a rendered session value for the test body.
 * @param value - Session value from the latest render.
 */
function capture(value: SessionValue): void {
  session = value;
}

/** Shows the signed-in email and status, and reports the session value. */
function Probe(): React.JSX.Element {
  const value = useSession();
  useEffect(() => {
    capture(value);
  });
  return (
    <div data-testid="probe" data-status={value.status}>
      {value.user?.email ?? "signed-out"}
    </div>
  );
}

/**
 * Mounts the provider with a probe and waits for the initial restore.
 * @param client - Client to inject.
 */
async function mount(client: UserClient = createMockUserClient()): Promise<void> {
  render(
    <SessionProvider client={client}>
      <Probe />
    </SessionProvider>,
  );
  await waitFor(() => {
    expect(screen.getByTestId("probe").dataset.status).toBe("ready");
  });
}

/** Returns the probe's session value, failing the test if missing. */
function current(): SessionValue {
  if (!session) throw new Error("Probe has not rendered");
  return session;
}

afterEach(() => {
  session = undefined;
});

describe("SessionContext", () => {
  test("4. signing in with a known email sets the user and stores the email", async () => {
    await mount();
    await act(() => current().signIn(ANALYST.email));
    expect(screen.getByTestId("probe").textContent).toBe(ANALYST.email);
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBe(ANALYST.email);
  });

  test("5. signing in with an unknown email rejects and leaves the session empty", async () => {
    await mount();
    const error = await act(() => captureRejection(current().signIn("nobody@example.com")));
    expect(error).toBeInstanceOf(UnknownUserError);
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  test("6. signing out clears the user and the stored email", async () => {
    await mount();
    await act(() => current().signIn(ANALYST.email));
    act(() => {
      current().signOut();
    });
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  test("7. a stored email restores the user and preferences on mount", async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, LOREN.email);
    await mount();
    expect(screen.getByTestId("probe").textContent).toBe(LOREN.email);
    expect(current().user).toEqual({ ...LOREN });
  });

  test("8. a stale stored email is cleared and the user is signed out", async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, "deleted@data-wizard.demo");
    await mount();
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  test("9. toggling dark and dev mode updates context and calls updatePreferences", async () => {
    const client = createMockUserClient();
    const updateSpy = spyOn(client, "updatePreferences");
    await mount(client);
    await act(() => current().signIn(ANALYST.email));

    await act(() => current().setDarkMode(true));
    expect(current().user?.preferences.darkMode).toBe(true);
    expect(updateSpy).toHaveBeenLastCalledWith(ANALYST.userId, { darkMode: true });

    await act(() => current().setDevMode(true));
    expect(current().user?.preferences.devMode).toBe(true);
    expect(updateSpy).toHaveBeenLastCalledWith(ANALYST.userId, { devMode: true });
  });

  test("8. the legacy id key from earlier versions is cleared", async () => {
    window.localStorage.setItem(LEGACY_SESSION_STORAGE_KEY, "u-analyst");
    await mount();
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
    expect(window.localStorage.getItem(LEGACY_SESSION_STORAGE_KEY)).toBeNull();
  });

  test("edge: unavailable localStorage still allows sign in", async () => {
    await withUnavailableStorage(async () => {
      await mount();
      await act(() => current().signIn(ANALYST.email));
      expect(screen.getByTestId("probe").textContent).toBe(ANALYST.email);
    });
  });

  test("edge: a rejected restore lookup leaves the user signed out", async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, ANALYST.email);
    const client = createMockUserClient();
    spyOn(client, "findByEmail").mockRejectedValue(new Error("network down"));
    await mount(client);
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
  });
});
