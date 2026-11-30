/** Tests for the Open AI Key floating form (plan case 27, and the original form cases). */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMockUserClient } from "../../../services/user/mock-user-client.ts";
import type { UserClient } from "../../../services/user/types.ts";
import { openAiKeyStorageKey } from "../../../state/open-ai-key-storage.ts";
import { ANALYST, renderApp, withUnavailableStorage } from "../../../../test/helpers.tsx";

const MULTI_LINE_KEY = "-----BEGIN PRIVATE KEY-----\nline-one\nline-two\n-----END PRIVATE KEY-----";

/**
 * Renders the app signed in and opens the Open AI key form from the settings menu.
 * @param client - Optional client to inject.
 * @returns user-event instance, the dialog element, and the client.
 */
async function openForm(client: UserClient = createMockUserClient()) {
  const user = userEvent.setup();
  const rendered = renderApp({ signedInAs: ANALYST, client });
  await user.click(await screen.findByRole("button", { name: /user settings/i }));
  await user.click(await screen.findByRole("menuitem", { name: /open ai key/i }));
  const dialog = await screen.findByRole("dialog", { name: "Open AI Key" });
  return { user, dialog, client, router: rendered.router };
}

/** Returns the key text box inside the dialog. */
function keyBox(dialog: HTMLElement): HTMLTextAreaElement {
  return within(dialog).getByRole<HTMLTextAreaElement>("textbox", { name: "Open AI key" });
}

/** Returns the key saved in browser storage for the analyst. */
function storedKey(): string | null {
  return window.localStorage.getItem(openAiKeyStorageKey(ANALYST.userId));
}

describe("OpenAiKeyModal", () => {
  test("Open AI Key opens the floating form and closes the dropdown", async () => {
    const { dialog } = await openForm();
    expect(dialog).toBeTruthy();
    await waitFor(() => {
      const dropdown = document.querySelector(".ant-dropdown");
      expect(dropdown?.classList.contains("ant-dropdown-hidden")).toBe(true);
    });
  });

  test("the help text says the key stays in this browser", async () => {
    const { dialog } = await openForm();
    expect(within(dialog).getByText(/stored in this browser only/i)).toBeTruthy();
  });

  test("27. Save stores a pasted multi-line key in browser storage, unchanged", async () => {
    const { user, dialog } = await openForm();
    keyBox(dialog).focus();
    await user.paste(MULTI_LINE_KEY);
    expect(keyBox(dialog).value).toBe(MULTI_LINE_KEY);

    await user.click(within(dialog).getByRole("button", { name: /save/i }));

    expect(await screen.findByText("Open AI key saved")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Open AI Key" })).toBeNull();
    });
    expect(storedKey()).toBe(MULTI_LINE_KEY);
  });

  test("27. the key is never sent to the user client", async () => {
    const client = createMockUserClient();
    const spies = [
      spyOn(client, "updatePreferences"),
      spyOn(client, "createConnection"),
      spyOn(client, "updateConnection"),
    ];
    const { user, dialog } = await openForm(client);
    keyBox(dialog).focus();
    await user.paste("secret-key");
    await user.click(within(dialog).getByRole("button", { name: /save/i }));
    await screen.findByText("Open AI key saved");
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  test("27. the key is kept after sign-out", async () => {
    const { user, dialog } = await openForm();
    keyBox(dialog).focus();
    await user.paste("kept-key");
    await user.click(within(dialog).getByRole("button", { name: /save/i }));
    await screen.findByText("Open AI key saved");

    await user.click(screen.getByRole("button", { name: /user settings/i }));
    await user.click(await screen.findByRole("menuitem", { name: /sign out/i }));
    await screen.findByRole("button", { name: /sign in/i });

    expect(storedKey()).toBe("kept-key");
  });

  test("Cancel closes the form without saving", async () => {
    const { user, dialog } = await openForm();
    keyBox(dialog).focus();
    await user.paste("abc");

    await user.click(within(dialog).getByRole("button", { name: /cancel/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Open AI Key" })).toBeNull();
    });
    expect(storedKey()).toBeNull();
  });

  test("Save with an empty box fails validation and does not save", async () => {
    const { user, dialog } = await openForm();

    await user.click(within(dialog).getByRole("button", { name: /save/i }));

    expect(await within(dialog).findByText("Paste an Open AI key")).toBeTruthy();
    expect(storedKey()).toBeNull();
  });

  test("27. a storage failure shows an error and keeps the form open with the text", async () => {
    const { user, dialog } = await openForm();
    keyBox(dialog).focus();
    await user.paste("abc");
    await withUnavailableStorage(async () => {
      await user.click(within(dialog).getByRole("button", { name: /save/i }));
      expect(await within(dialog).findByText("Could not save the Open AI key. Try again.")).toBeTruthy();
      expect(screen.getByRole("dialog", { name: "Open AI Key" })).toBeTruthy();
      expect(keyBox(dialog).value).toBe("abc");
    });
  });
});
