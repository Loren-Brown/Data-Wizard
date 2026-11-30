/** Tests for the app shell layout (plan cases 14–18 and edge cases). */
import { describe, expect, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  ANALYST,
  ENGINEER,
  MOBILE_WIDTH,
  renderApp,
  setViewportWidth,
} from "../../../tests/helpers/helpers.tsx";

/** Returns the primary navigation landmark. */
function nav(): HTMLElement {
  return screen.getByRole("navigation", { name: "Main navigation" });
}

describe("AppLayout", () => {
  test("14. desktop shows Home and Explorer tabs and the settings menu", async () => {
    renderApp({ signedInAs: ANALYST });
    await screen.findByRole("navigation", { name: "Main navigation" });
    expect(within(nav()).getByText("Home")).toBeTruthy();
    expect(within(nav()).getByText("Explorer")).toBeTruthy();
    expect(screen.getByRole("button", { name: /user settings/i })).toBeTruthy();
  });

  test("15. the Status tab appears only with dev mode on", async () => {
    const { unmount } = renderApp({ signedInAs: ANALYST });
    await screen.findByRole("navigation", { name: "Main navigation" });
    expect(within(nav()).queryByText("Status")).toBeNull();
    unmount();

    renderApp({ signedInAs: ENGINEER });
    await screen.findByRole("navigation", { name: "Main navigation" });
    expect(within(nav()).getByText("Status")).toBeTruthy();
  });

  test("16. clicking a tab navigates and marks it active", async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ signedInAs: ANALYST });
    await screen.findByRole("navigation", { name: "Main navigation" });

    await user.click(within(nav()).getByText("Explorer"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/explorer");
    });
    const active = nav().querySelector(".ant-menu-item-selected");
    expect(active?.textContent).toContain("Explorer");
  });

  test("17. mobile hides tabs and settings behind a hamburger drawer", async () => {
    setViewportWidth(MOBILE_WIDTH);
    const user = userEvent.setup();
    renderApp({ signedInAs: ANALYST });

    const hamburger = await screen.findByRole("button", { name: "Open navigation" });
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
    expect(screen.queryByRole("button", { name: /user settings/i })).toBeNull();

    await user.click(hamburger);
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("Home")).toBeTruthy();
    expect(within(drawer).getByText("Explorer")).toBeTruthy();
    expect(within(drawer).getByRole("switch", { name: "Dark mode" })).toBeTruthy();
    expect(within(drawer).getByRole("switch", { name: "Dev mode" })).toBeTruthy();
    expect(within(drawer).getByText("Sign out")).toBeTruthy();
  });

  test("18. the footer renders the project name and repo link", async () => {
    renderApp({ signedInAs: ANALYST });
    const footer = await screen.findByRole("contentinfo");
    expect(footer.textContent).toContain("Data Wizard");
    expect(within(footer).getByRole("link", { name: /github/i })).toBeTruthy();
  });

  test("edge: growing past the md breakpoint closes the drawer", async () => {
    setViewportWidth(MOBILE_WIDTH);
    const user = userEvent.setup();
    renderApp({ signedInAs: ANALYST });
    await user.click(await screen.findByRole("button", { name: "Open navigation" }));
    await screen.findByRole("dialog");

    setViewportWidth(1280);

    await screen.findByRole("navigation", { name: "Main navigation" });
    expect(screen.queryByRole("button", { name: "Open navigation" })).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
