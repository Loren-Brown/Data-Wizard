/** Tests for the header user settings dropdown (plan cases 19–21). */
import { describe, expect, test } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ANALYST, LOREN, renderApp } from "../../../../tests/helpers/helpers.tsx";

/** Opens the settings dropdown and returns the user-event instance. */
async function openMenu(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /user settings/i }));
  await screen.findByRole("switch", { name: "Dark mode" });
  return user;
}

describe("UserSettingsMenu", () => {
  test("28. the settings button is labelled with the user's full name", async () => {
    renderApp({ signedInAs: LOREN });
    expect(await screen.findByRole("button", { name: "User settings for Loren Brown" })).toBeTruthy();
  });

  test("19. shows dark mode, dev mode, Connections, Open Router Key, and Sign out", async () => {
    renderApp({ signedInAs: ANALYST });
    await openMenu();
    expect(screen.getByRole("switch", { name: "Dark mode" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Dev mode" })).toBeTruthy();
    const connections = screen.getByRole("menuitem", { name: /connections/i });
    expect(connections.getAttribute("aria-disabled")).not.toBe("true");
    expect(screen.getByRole("menuitem", { name: /open router key/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /sign out/i })).toBeTruthy();
  });

  test("20. flipping a switch toggles the preference and keeps the menu open", async () => {
    const { client } = renderApp({ signedInAs: ANALYST });
    const user = await openMenu();

    await user.click(screen.getByRole("switch", { name: "Dark mode" }));

    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "Dark mode" }).getAttribute("aria-checked")).toBe(
        "true",
      );
    });
    expect((await client.getPreferences(ANALYST.userId)).darkMode).toBe(true);
    const dropdown = screen.getByRole("switch", { name: "Dark mode" }).closest(".ant-dropdown");
    expect(dropdown?.classList.contains("ant-dropdown-hidden")).toBe(false);
  });

  test("21. Sign out signs the user out and goes to /sign-in", async () => {
    const { router } = renderApp({ signedInAs: ANALYST });
    const user = await openMenu();

    await user.click(screen.getByRole("menuitem", { name: /sign out/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/sign-in");
    });
    expect(await screen.findByRole("button", { name: /sign in/i })).toBeTruthy();
  });
});
