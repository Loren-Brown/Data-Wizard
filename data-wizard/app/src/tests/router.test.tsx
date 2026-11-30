/** Tests for the route table and guards (plan cases 10–13 and edge cases). */
import { describe, expect, test } from "bun:test";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ANALYST, ENGINEER, renderApp } from "../../test/helpers.tsx";

describe("router guards", () => {
  test.each(["/", "/explorer", "/status"])(
    "10. signed-out visit to %s redirects to /sign-in",
    async (path) => {
      const { router } = renderApp({ route: path });
      await waitFor(() => {
        expect(router.state.location.pathname).toBe("/sign-in");
      });
    },
  );

  test("11. signed-in visit to /sign-in redirects to /", async () => {
    const { router } = renderApp({ route: "/sign-in", signedInAs: ANALYST });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  test("12. /status with dev mode off redirects to /", async () => {
    const { router } = renderApp({ route: "/status", signedInAs: ANALYST });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  test("12. /status with dev mode on renders the Status view", async () => {
    const { router } = renderApp({ route: "/status", signedInAs: ENGINEER });
    expect(await screen.findByRole("heading", { name: "Service Status" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/status");
  });

  test("13. an unknown path renders Not Found", async () => {
    renderApp({ route: "/does-not-exist" });
    expect(await screen.findByText("Page not found")).toBeTruthy();
  });

  test("edge: turning dev mode off while on /status redirects to /", async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ route: "/status", signedInAs: ENGINEER });
    await screen.findByRole("heading", { name: "Service Status" });

    await user.click(screen.getByRole("button", { name: /user settings/i }));
    await user.click(await screen.findByRole("switch", { name: "Dev mode" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  test("edge: restoring a session does not flash the sign-in page", async () => {
    const { router } = renderApp({ route: "/explorer", signedInAs: ANALYST });
    expect(await screen.findByRole("heading", { name: "Warehouse Explorer" })).toBeTruthy();
    await act(() => Promise.resolve());
    expect(router.state.location.pathname).toBe("/explorer");
  });
});
