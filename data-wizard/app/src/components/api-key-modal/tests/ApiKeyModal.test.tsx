/** Tests for the Open API Key floating form (plan cases 28–33). */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMockUserClient } from "../../../services/user/mock-user-client.ts";
import { ANALYST, renderApp } from "../../../../test/helpers.tsx";

const MULTI_LINE_KEY = "-----BEGIN PRIVATE KEY-----\nline-one\nline-two\n-----END PRIVATE KEY-----";

/**
 * Renders the app signed in and opens the API key form from the settings menu.
 * @param client - Optional client to inject.
 * @returns user-event instance, the dialog element, and the client.
 */
async function openForm(client = createMockUserClient()) {
  const user = userEvent.setup();
  renderApp({ signedInAs: ANALYST, client });
  await user.click(await screen.findByRole("button", { name: /user settings/i }));
  await user.click(await screen.findByRole("menuitem", { name: /open api key/i }));
  const dialog = await screen.findByRole("dialog", { name: "Open API Key" });
  return { user, dialog, client };
}

/** Returns the key text box inside the dialog. */
function keyBox(dialog: HTMLElement): HTMLTextAreaElement {
  return within(dialog).getByRole<HTMLTextAreaElement>("textbox", { name: "API key" });
}

describe("ApiKeyModal", () => {
  test("28. Open API Key opens the floating form and closes the dropdown", async () => {
    const { dialog } = await openForm();
    expect(dialog).toBeTruthy();
    await waitFor(() => {
      const dropdown = document.querySelector(".ant-dropdown");
      expect(dropdown?.classList.contains("ant-dropdown-hidden")).toBe(true);
    });
  });

  test("29. the text box is multi-line and keeps a pasted key unchanged", async () => {
    const { user, dialog } = await openForm();
    const box = keyBox(dialog);
    expect(box.tagName).toBe("TEXTAREA");
    box.focus();
    await user.paste(MULTI_LINE_KEY);
    expect(box.value).toBe(MULTI_LINE_KEY);
  });

  test("30. Cancel closes the form without saving", async () => {
    const client = createMockUserClient();
    const saveSpy = spyOn(client, "saveApiKey");
    const { user, dialog } = await openForm(client);
    keyBox(dialog).focus();
    await user.paste("abc");

    await user.click(within(dialog).getByRole("button", { name: /cancel/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Open API Key" })).toBeNull();
    });
    expect(saveSpy).not.toHaveBeenCalled();
  });

  test("31. Save stores the key, closes the form, and confirms", async () => {
    const { user, dialog, client } = await openForm();
    keyBox(dialog).focus();
    await user.paste(MULTI_LINE_KEY);

    await user.click(within(dialog).getByRole("button", { name: /save/i }));

    expect(await screen.findByText("API key saved")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Open API Key" })).toBeNull();
    });
    expect(client.getStoredApiKey(ANALYST.id)).toBe(MULTI_LINE_KEY);
  });

  test("32. Save with an empty box fails validation and does not save", async () => {
    const client = createMockUserClient();
    const saveSpy = spyOn(client, "saveApiKey");
    const { user, dialog } = await openForm(client);

    await user.click(within(dialog).getByRole("button", { name: /save/i }));

    expect(await within(dialog).findByText("Paste an API key")).toBeTruthy();
    expect(saveSpy).not.toHaveBeenCalled();
  });

  test("33. a failed save shows an error and keeps the form open with the text", async () => {
    const client = createMockUserClient();
    spyOn(client, "saveApiKey").mockRejectedValue(new Error("service down"));
    const { user, dialog } = await openForm(client);
    keyBox(dialog).focus();
    await user.paste("abc");

    await user.click(within(dialog).getByRole("button", { name: /save/i }));

    expect(await within(dialog).findByText("Could not save the API key. Try again.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Open API Key" })).toBeTruthy();
    expect(keyBox(dialog).value).toBe("abc");
  });
});
