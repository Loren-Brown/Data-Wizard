/** Tests for the emulated sign-in view (plan cases 22–25 and edge cases). */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMockUserClient } from "../../../services/user/mock-user-client.ts";
import { DEFAULT_USER_EMAIL } from "../../../services/user/default-user.ts";
import { ANALYST, renderApp } from "../../../../tests/helpers/helpers.tsx";

/**
 * Fills the sign-in form and submits it.
 * @param email - Email to type.
 * @param password - Password to type (ignored by the app).
 */
async function submit(email: string, password = "anything"): Promise<void> {
  const user = userEvent.setup();
  const emailBox = await screen.findByLabelText("Email");
  if (email) await user.type(emailBox, email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: /sign in/i }));
}

describe("SignInView", () => {
  test("22. a known email with any password goes to /", async () => {
    const { router } = renderApp({ route: "/sign-in" });
    await submit(ANALYST.email, "wrong-password");
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  test("23. an unknown email shows an inline error and stays", async () => {
    const { router } = renderApp({ route: "/sign-in" });
    await submit("nobody@example.com");
    expect(await screen.findByText("No user found for that email.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  test.each([
    ["empty", ""],
    ["invalid", "not-an-email"],
  ])("24. an %s email fails validation without calling the client", async (_label, email) => {
    const client = createMockUserClient();
    const findSpy = spyOn(client, "findByEmail");
    renderApp({ route: "/sign-in", client });
    await submit(email);
    expect(await screen.findByText(/enter a valid email/i)).toBeTruthy();
    expect(findSpy).not.toHaveBeenCalled();
  });

  test("25. renders without the app header or footer", async () => {
    renderApp({ route: "/sign-in" });
    await screen.findByRole("button", { name: /sign in/i });
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
    expect(screen.queryByRole("contentinfo")).toBeNull();
  });

  test("the helper text shows the default user's email", async () => {
    renderApp({ route: "/sign-in" });
    await screen.findByRole("button", { name: /sign in/i });
    expect(DEFAULT_USER_EMAIL).toBe("loren.brown@data-wizard.demo");
    expect(screen.getByText(DEFAULT_USER_EMAIL)).toBeTruthy();
    expect(screen.getByText(/default user/i)).toBeTruthy();
  });

  test("signing in with the default user's email looks the user up through the client", async () => {
    const client = createMockUserClient();
    const findSpy = spyOn(client, "findByEmail");
    const { router } = renderApp({ route: "/sign-in", client });
    await submit(DEFAULT_USER_EMAIL);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(findSpy).toHaveBeenCalledWith(DEFAULT_USER_EMAIL);
  });

  test("edge: a client failure shows an error instead of crashing", async () => {
    const client = createMockUserClient();
    spyOn(client, "findByEmail").mockRejectedValue(new Error("network down"));
    const { router } = renderApp({ route: "/sign-in", client });
    await submit(ANALYST.email);
    expect(await screen.findByText("Sign-in failed. Try again.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/sign-in");
  });
});
