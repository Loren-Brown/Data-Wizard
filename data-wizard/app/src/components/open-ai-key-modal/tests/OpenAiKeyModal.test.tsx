/** Tests for the Open Router Key form: key and model saved through the users service (agent plan cases 12–16). */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMockUserClient } from "../../../services/user/mock-user-client.ts";
import type { UserClient } from "../../../services/user/types.ts";
import { ANALYST, renderApp } from "../../../../tests/helpers/helpers.tsx";
import { AGENT_MODELS, DEFAULT_AGENT_MODEL } from "../agent-models.ts";
import { legacyKeyStorageKey } from "../OpenAiKeyModal.tsx";

const KEY = "sk-proj-1234567890wxyz";

/**
 * Renders the app signed in and opens the Open Router key form from the settings menu.
 * @param client - Optional client to inject.
 * @returns user-event instance, the dialog element, and the client.
 */
async function openForm(client: UserClient = createMockUserClient()) {
  const user = userEvent.setup();
  renderApp({ signedInAs: ANALYST, client });
  await user.click(await screen.findByRole("button", { name: /user settings/i }));
  await user.click(await screen.findByRole("menuitem", { name: /open router key/i }));
  const dialog = await screen.findByRole("dialog", { name: "Open Router Key" });
  // Wait for the settings to load (the model picker appears).
  await within(dialog).findByRole("combobox", { name: "Model" });
  return { user, dialog, client };
}

/** Returns the password-style key box inside the dialog. */
function keyBox(dialog: HTMLElement): HTMLInputElement {
  return within(dialog).getByLabelText<HTMLInputElement>("Open Router key");
}

/**
 * Returns the model shown as selected in the picker.
 * @param dialog - The form's dialog.
 */
function selectedModel(dialog: HTMLElement): string | null | undefined {
  return dialog.querySelector(".ant-select-content")?.getAttribute("title");
}

/**
 * Picks a model from the open picker.
 * @param user - user-event instance.
 * @param dialog - The form's dialog.
 * @param label - Option label to click.
 */
async function pickModel(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, label: string): Promise<void> {
  await user.click(within(dialog).getByRole("combobox", { name: "Model" }));
  const option = await screen.findByText(label, { selector: ".ant-select-item-option-content *" });
  await user.click(option);
}

/**
 * A client with a key already saved for the analyst.
 * @param model - Saved model.
 */
async function clientWithSavedKey(model = "openai/gpt-5-mini"): Promise<UserClient> {
  const client = createMockUserClient();
  await client.saveAgentSettings(ANALYST.userId, { model, apiKey: KEY });
  return client;
}

describe("OpenAiKeyModal: loading", () => {
  test("12. Open Router Key opens the form and closes the dropdown", async () => {
    const { dialog } = await openForm();
    expect(dialog).toBeTruthy();
    await waitFor(() => {
      const dropdown = document.querySelector(".ant-dropdown");
      expect(dropdown?.classList.contains("ant-dropdown-hidden")).toBe(true);
    });
  });

  test("12. with nothing saved, the default model is preselected and every model is offered", async () => {
    const { user, dialog } = await openForm();
    const defaultLabel = AGENT_MODELS.find((model) => model.id === DEFAULT_AGENT_MODEL)?.label;
    expect(selectedModel(dialog)).toBe(defaultLabel);
    await user.click(within(dialog).getByRole("combobox", { name: "Model" }));
    for (const model of AGENT_MODELS) {
      expect(await screen.findByText(model.note)).toBeTruthy();
    }
  });

  test("12. the saved model is preselected", async () => {
    const { dialog } = await openForm(await clientWithSavedKey("openai/gpt-5-nano"));
    expect(selectedModel(dialog)).toBe("GPT-5 nano");
  });

  test("12. Claude Opus 5.5 is offered, and preselected when saved", async () => {
    expect(AGENT_MODELS.map((model) => model.id)).toContain("anthropic/claude-opus-5.5");
    const { dialog } = await openForm(await clientWithSavedKey("anthropic/claude-opus-5.5"));
    expect(selectedModel(dialog)).toBe("Claude Opus 5.5");
  });

  test("15. a failed load shows an error with Retry, and Retry loads the form", async () => {
    const client = createMockUserClient();
    const getSettings = spyOn(client, "getAgentSettings").mockRejectedValueOnce(new Error("down"));
    const user = userEvent.setup();
    renderApp({ signedInAs: ANALYST, client });
    await user.click(await screen.findByRole("button", { name: /user settings/i }));
    await user.click(await screen.findByRole("menuitem", { name: /open router key/i }));
    const dialog = await screen.findByRole("dialog", { name: "Open Router Key" });

    expect(await within(dialog).findByText("Could not load your agent settings.")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: /retry/i }));
    expect(await within(dialog).findByRole("combobox", { name: "Model" })).toBeTruthy();
    expect(getSettings).toHaveBeenCalledTimes(2);
  });
});

describe("OpenAiKeyModal: saving", () => {
  test("13. with no saved key, Save with an empty box asks for a key and saves nothing", async () => {
    const client = createMockUserClient();
    const save = spyOn(client, "saveAgentSettings");
    const { user, dialog } = await openForm(client);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Paste an Open Router key")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  test("14. Save sends the key and chosen model, confirms, and closes", async () => {
    const client = createMockUserClient();
    const save = spyOn(client, "saveAgentSettings");
    const { user, dialog } = await openForm(client);
    await pickModel(user, dialog, "GPT-5 mini");
    keyBox(dialog).focus();
    await user.paste(KEY);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Agent settings saved")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Open Router Key" })).toBeNull();
    });
    expect(save).toHaveBeenCalledWith(ANALYST.userId, { model: "openai/gpt-5-mini", apiKey: KEY });
    expect(await client.getAgentSettings(ANALYST.userId)).toMatchObject({ model: "openai/gpt-5-mini", hasApiKey: true });
  });

  test("14. the key is never kept in browser storage, and an old browser-stored key is removed", async () => {
    window.localStorage.setItem(legacyKeyStorageKey(ANALYST.userId), "old-browser-key");
    const { user, dialog } = await openForm();
    keyBox(dialog).focus();
    await user.paste(KEY);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await screen.findByText("Agent settings saved");

    expect(window.localStorage.getItem(legacyKeyStorageKey(ANALYST.userId))).toBeNull();
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const storageKey = window.localStorage.key(index) ?? "";
      expect(window.localStorage.getItem(storageKey) ?? "").not.toContain(KEY);
    }
  });

  test("13. with a saved key, the hint shows and a blank box saves only the model", async () => {
    const client = await clientWithSavedKey();
    const save = spyOn(client, "saveAgentSettings");
    const { user, dialog } = await openForm(client);
    expect(within(dialog).getByText(/a key ending in …wxyz is saved/i)).toBeTruthy();

    await pickModel(user, dialog, "GPT-5");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await screen.findByText("Agent settings saved");
    expect(save).toHaveBeenCalledWith(ANALYST.userId, { model: "openai/gpt-5" });
    expect(await client.getAgentSettings(ANALYST.userId)).toMatchObject({ model: "openai/gpt-5", hasApiKey: true });
  });

  test("15. a failed save shows an error and keeps the form open with the key", async () => {
    const client = createMockUserClient();
    spyOn(client, "saveAgentSettings").mockRejectedValueOnce(new Error("down"));
    const { user, dialog } = await openForm(client);
    keyBox(dialog).focus();
    await user.paste(KEY);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByText("Could not save your agent settings. Try again.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Open Router Key" })).toBeTruthy();
    expect(keyBox(dialog).value).toBe(KEY);
  });

  test("Cancel closes the form without saving", async () => {
    const client = createMockUserClient();
    const save = spyOn(client, "saveAgentSettings");
    const { user, dialog } = await openForm(client);
    keyBox(dialog).focus();
    await user.paste(KEY);
    await user.click(within(dialog).getByRole("button", { name: /cancel/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Open Router Key" })).toBeNull();
    });
    expect(save).not.toHaveBeenCalled();
  });
});

describe("OpenAiKeyModal: removing the key", () => {
  test("16. Remove saved key removes it and hides the hint", async () => {
    const client = await clientWithSavedKey();
    const remove = spyOn(client, "removeAgentApiKey");
    const { user, dialog } = await openForm(client);
    await user.click(within(dialog).getByRole("button", { name: /remove saved key/i }));

    await waitFor(() => {
      expect(within(dialog).queryByText(/a key ending in/i)).toBeNull();
    });
    expect(remove).toHaveBeenCalledWith(ANALYST.userId);
    expect(await client.getAgentSettings(ANALYST.userId)).toMatchObject({ hasApiKey: false, model: "openai/gpt-5-mini" });
  });

  test("16. Remove saved key is not shown when no key is saved", async () => {
    const { dialog } = await openForm();
    expect(within(dialog).queryByRole("button", { name: /remove saved key/i })).toBeNull();
  });
});
