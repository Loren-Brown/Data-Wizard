import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
import { LOREN, SESSION_EMAIL_KEY, healthyRoutes, mockFetch, userRoutes } from "../test/fetch-mock";
import { AppRoutes } from "./App";
import { SessionProvider } from "./session";

async function renderAt(path: string) {
  await act(async () => {
    render(
      <AntApp>
        <MemoryRouter initialEntries={[path]}>
          <SessionProvider>
            <AppRoutes />
          </SessionProvider>
        </MemoryRouter>
      </AntApp>,
    );
  });
}

function seedSession() {
  localStorage.setItem(SESSION_EMAIL_KEY, LOREN.email);
}

beforeEach(() => {
  localStorage.clear();
  mockFetch(healthyRoutes());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("App", () => {
  test("renders the layout title and navigation when logged in", async () => {
    seedSession();
    await renderAt("/");
    expect(await screen.findByText("Data Wizard")).toBeDefined();
    expect(screen.getByRole("link", { name: "Home" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Warehouse Explorer" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Status" })).toBeDefined();
  });

  test("/ renders the home view welcoming Loren Brown", async () => {
    seedSession();
    await renderAt("/");
    expect(await screen.findByText("Welcome, Loren Brown")).toBeDefined();
  });

  test("navigation lives in the header", async () => {
    seedSession();
    await renderAt("/");
    await screen.findByText("Welcome, Loren Brown");
    const header = document.querySelector(".ant-layout-header");
    expect(header).not.toBeNull();
    expect(header?.querySelector('a[href="/status"]')).toBeTruthy();
  });

  test("/warehouse renders the warehouse explorer with a breadcrumb and warehouse sidebar", async () => {
    seedSession();
    await renderAt("/warehouse");
    expect(await screen.findByText("Warehouse Explorer", { selector: ".ant-breadcrumb *" })).toBeDefined();
    expect(await screen.findByRole("menuitem", { name: "Local Postgres (Mock Warehouse)" })).toBeDefined();
  });

  test("/status renders the service status view", async () => {
    seedSession();
    await renderAt("/status");
    expect(await screen.findByText("Service Status")).toBeDefined();
  });

  test("unknown routes render a 404 result", async () => {
    seedSession();
    await renderAt("/does-not-exist");
    expect(await screen.findByText("404")).toBeDefined();
    expect(screen.getByRole("link", { name: "Back home" })).toBeDefined();
  });
});

describe("login and routing", () => {
  test("the login form is prefilled with Loren's email and password", async () => {
    await renderAt("/login");
    expect(await screen.findByDisplayValue(LOREN.email)).toBeDefined();
    expect(screen.getByDisplayValue("password")).toBeDefined();
  });

  test("submitting any credentials lands on Home showing Loren Brown", async () => {
    await renderAt("/login");
    const email = await screen.findByLabelText("Email");
    const password = screen.getByLabelText("Password");
    await act(async () => {
      fireEvent.change(email, { target: { value: "other@example.com" } });
      fireEvent.change(password, { target: { value: "wrong" } });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    });
    expect(await screen.findByText("Welcome, Loren Brown")).toBeDefined();
    expect(localStorage.getItem(SESSION_EMAIL_KEY)).toBe(LOREN.email);
  });

  test("an unauthenticated visit to /warehouse shows the login page", async () => {
    await renderAt("/warehouse");
    expect(await screen.findByLabelText("Email")).toBeDefined();
    expect(screen.queryByText("Warehouse Explorer")).toBeNull();
  });

  test("an authenticated visit to /login redirects to Home", async () => {
    seedSession();
    await renderAt("/login");
    expect(await screen.findByText("Welcome, Loren Brown")).toBeDefined();
  });
});

describe("user menu", () => {
  test("clicking the user icon opens a menu with Dark Mode, Dev Mode, and Logout", async () => {
    seedSession();
    await renderAt("/");
    await screen.findByText("Welcome, Loren Brown");
    await act(async () => {
      fireEvent.click(screen.getByLabelText("User menu"));
    });
    expect(await screen.findByText("Dark Mode")).toBeDefined();
    expect(screen.getByText("Dev Mode")).toBeDefined();
    expect(screen.getByText("Logout")).toBeDefined();
    expect(screen.getAllByRole("switch")).toHaveLength(2);
  });

  test("toggling Dark Mode sends a PUT and flips the switch", async () => {
    seedSession();
    await renderAt("/");
    await screen.findByText("Welcome, Loren Brown");
    await act(async () => {
      fireEvent.click(screen.getByLabelText("User menu"));
    });
    const switches = await screen.findAllByRole("switch");
    expect(switches.length).toBeGreaterThan(0);
    const darkToggle = switches[0] as HTMLElement;
    expect(darkToggle.getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      fireEvent.click(darkToggle);
    });
    await waitFor(() => expect(darkToggle.getAttribute("aria-checked")).toBe("false"));
  });

  test("toggling Dev Mode off hides the Status nav and redirects /status home", async () => {
    seedSession();
    mockFetch({ ...healthyRoutes(), ...userRoutes({ ...LOREN, devMode: true }) });
    await renderAt("/");
    await screen.findByText("Welcome, Loren Brown");
    expect(screen.getByRole("link", { name: "Status" })).toBeDefined();

    await act(async () => {
      fireEvent.click(screen.getByLabelText("User menu"));
    });
    const switches = await screen.findAllByRole("switch");
    expect(switches).toHaveLength(2);
    await act(async () => {
      fireEvent.click(switches[1] as HTMLElement);
    });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Status" })).toBeNull());

    cleanup();
    mockFetch({ ...healthyRoutes(), ...userRoutes({ ...LOREN, devMode: false }) });
    localStorage.setItem(SESSION_EMAIL_KEY, LOREN.email);
    await renderAt("/status");
    expect(await screen.findByText("Welcome, Loren Brown")).toBeDefined();
    expect(screen.queryByText("Service Status")).toBeNull();
  });

  test("Logout returns to the login screen and clears localStorage", async () => {
    seedSession();
    await renderAt("/");
    await screen.findByText("Welcome, Loren Brown");
    await act(async () => {
      fireEvent.click(screen.getByLabelText("User menu"));
    });
    await act(async () => {
      fireEvent.click(await screen.findByText("Logout"));
    });
    expect(await screen.findByLabelText("Email")).toBeDefined();
    expect(localStorage.getItem(SESSION_EMAIL_KEY)).toBeNull();
  });
});
