import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { LOREN, SESSION_EMAIL_KEY, healthyRoutes, json, mockFetch, userRoutes } from "../test/fetch-mock";
import { SessionProvider, useSession } from "./session";

function Probe() {
  const session = useSession();
  return (
    <div>
      <span data-testid="email">{session.email ?? "none"}</span>
      <span data-testid="name">
        {session.user ? `${session.user.firstName} ${session.user.lastName}` : "none"}
      </span>
      <span data-testid="dark">{String(session.user?.darkMode)}</span>
      <span data-testid="dev">{String(session.user?.devMode)}</span>
      <button type="button" onClick={() => session.login("other@example.com")}>
        login
      </button>
      <button type="button" onClick={() => session.logout()}>
        logout
      </button>
      <button type="button" onClick={() => void session.setDarkMode(false)}>
        light
      </button>
      <button type="button" onClick={() => void session.setDarkMode(true)}>
        dark
      </button>
      <button type="button" onClick={() => void session.setDevMode(false)}>
        hide-status
      </button>
      <button type="button" onClick={() => void session.setDevMode(true)}>
        show-status
      </button>
    </div>
  );
}

function mount() {
  return render(
    <AntApp>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </AntApp>,
  );
}

beforeEach(() => {
  localStorage.clear();
  mockFetch(healthyRoutes());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("SessionProvider", () => {
  test("login stores Loren's email even when another email was typed, and logout clears it", async () => {
    mount();
    expect(screen.getByTestId("email").textContent).toBe("none");
    await act(async () => {
      fireEvent.click(screen.getByText("login"));
    });
    expect(localStorage.getItem(SESSION_EMAIL_KEY)).toBe(LOREN.email);
    expect(screen.getByTestId("email").textContent).toBe(LOREN.email);
    await waitFor(() => expect(screen.getByTestId("name").textContent).toBe("Loren Brown"));
    await act(async () => {
      fireEvent.click(screen.getByText("logout"));
    });
    expect(localStorage.getItem(SESSION_EMAIL_KEY)).toBeNull();
    expect(screen.getByTestId("email").textContent).toBe("none");
    expect(screen.getByTestId("name").textContent).toBe("none");
  });

  test("restores a stored session and loads the user from the user service", async () => {
    localStorage.setItem(SESSION_EMAIL_KEY, LOREN.email);
    mount();
    expect(screen.getByTestId("email").textContent).toBe(LOREN.email);
    await waitFor(() => expect(screen.getByTestId("name").textContent).toBe("Loren Brown"));
    expect(screen.getByTestId("dark").textContent).toBe("true");
    expect(screen.getByTestId("dev").textContent).toBe("true");
  });

  test("setDarkMode sends a PUT and updates state; a failed PUT switches back", async () => {
    localStorage.setItem(SESSION_EMAIL_KEY, LOREN.email);
    const routes = { ...healthyRoutes(), ...userRoutes() };
    const prefsPath = `/api/user/users/${encodeURIComponent(LOREN.email)}/preferences`;
    let failNext = false;
    routes[`PUT ${prefsPath}`] = () => {
      if (failNext) return json({ error: "Users database unavailable" }, 503);
      failNext = false;
      return json({ darkMode: false, devMode: true });
    };
    mockFetch(routes);
    mount();
    await waitFor(() => expect(screen.getByTestId("dark").textContent).toBe("true"));

    await act(async () => {
      fireEvent.click(screen.getByText("light"));
    });
    await waitFor(() => expect(screen.getByTestId("dark").textContent).toBe("false"));

    failNext = true;
    await act(async () => {
      fireEvent.click(screen.getByText("dark"));
    });
    await waitFor(() => expect(screen.getByTestId("dark").textContent).toBe("false"));
  });

  test("setDevMode sends a PUT and updates state; a failed PUT switches back", async () => {
    localStorage.setItem(SESSION_EMAIL_KEY, LOREN.email);
    const routes = { ...healthyRoutes(), ...userRoutes() };
    const prefsPath = `/api/user/users/${encodeURIComponent(LOREN.email)}/preferences`;
    let failNext = false;
    routes[`PUT ${prefsPath}`] = () => {
      if (failNext) return json({ error: "Users database unavailable" }, 503);
      failNext = false;
      return json({ darkMode: true, devMode: false });
    };
    mockFetch(routes);
    mount();
    await waitFor(() => expect(screen.getByTestId("dev").textContent).toBe("true"));

    await act(async () => {
      fireEvent.click(screen.getByText("hide-status"));
    });
    await waitFor(() => expect(screen.getByTestId("dev").textContent).toBe("false"));

    failNext = true;
    await act(async () => {
      fireEvent.click(screen.getByText("show-status"));
    });
    await waitFor(() => expect(screen.getByTestId("dev").textContent).toBe("false"));
  });
});
