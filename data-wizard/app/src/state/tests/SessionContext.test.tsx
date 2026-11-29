/** Tests for SessionProvider and useSession (plan cases 4–9 and edge cases). */
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { useEffect } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { SessionProvider, useSession, type SessionValue } from "../SessionContext.tsx";
import { UnknownUserError } from "../errors.ts";
import { SESSION_STORAGE_KEY } from "../session-storage.ts";
import { createMockUserClient } from "../../services/user/mock-user-client.ts";
import type { UserClient } from "../../services/user/types.ts";
import { ANALYST, captureRejection } from "../../../test/helpers.tsx";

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
  test("4. signing in with a known email sets the user and stores the id", async () => {
    await mount();
    await act(() => current().signIn(ANALYST.email));
    expect(screen.getByTestId("probe").textContent).toBe(ANALYST.email);
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBe(ANALYST.id);
  });

  test("5. signing in with an unknown email rejects and leaves the session empty", async () => {
    await mount();
    const error = await act(() => captureRejection(current().signIn("nobody@example.com")));
    expect(error).toBeInstanceOf(UnknownUserError);
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  test("6. signing out clears the user and the stored id", async () => {
    await mount();
    await act(() => current().signIn(ANALYST.email));
    act(() => {
      current().signOut();
    });
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  test("7. a valid stored id restores the session on mount", async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, ANALYST.id);
    await mount();
    expect(screen.getByTestId("probe").textContent).toBe(ANALYST.email);
  });

  test("8. a stale stored id is cleared and the user is signed out", async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, "deleted-user");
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
    expect(updateSpy).toHaveBeenLastCalledWith(ANALYST.id, { darkMode: true });

    await act(() => current().setDevMode(true));
    expect(current().user?.preferences.devMode).toBe(true);
    expect(updateSpy).toHaveBeenLastCalledWith(ANALYST.id, { devMode: true });
  });

  test("saveApiKey forwards the key for the signed-in user", async () => {
    const client = createMockUserClient();
    const saveSpy = spyOn(client, "saveApiKey");
    await mount(client);
    await act(() => current().signIn(ANALYST.email));
    await act(() => current().saveApiKey("secret"));
    expect(saveSpy).toHaveBeenCalledWith(ANALYST.id, "secret");
  });

  test("edge: unavailable localStorage still allows sign in", async () => {
    const getSpy = spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    const setSpy = spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    try {
      await mount();
      await act(() => current().signIn(ANALYST.email));
      expect(screen.getByTestId("probe").textContent).toBe(ANALYST.email);
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
  });

  test("edge: a rejected restore lookup leaves the user signed out", async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, ANALYST.id);
    const client = createMockUserClient();
    spyOn(client, "getUser").mockRejectedValue(new Error("network down"));
    await mount(client);
    expect(screen.getByTestId("probe").textContent).toBe("signed-out");
  });
});
