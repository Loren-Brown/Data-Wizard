/** Tests for the floating Connections view (app SPEC: User Settings). */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UserServiceError } from "../../../services/user/http-user-client.ts";
import { createMockUserClient, DEMO_CONNECTION_SEED } from "../../../services/user/mock-user-client.ts";
import type { UserClient } from "../../../services/user/types.ts";
import { ANALYST, LOREN, renderApp } from "../../../../tests/helpers/helpers.tsx";
import type { SeedUser } from "../../../services/user/mock-user-client.ts";

/**
 * Signs in, opens the settings menu, and opens Connections.
 * @param options - Signed-in user and client.
 * @returns user-event instance, the dialog, and the client.
 */
async function openConnections({ as = LOREN, client = createMockUserClient() }: { as?: SeedUser; client?: UserClient } = {}) {
  const user = userEvent.setup();
  renderApp({ signedInAs: as, client });
  await user.click(await screen.findByRole("button", { name: /user settings/i }));
  await user.click(await screen.findByRole("menuitem", { name: /connections/i }));
  const dialog = await screen.findByRole("dialog", { name: "Connections" });
  return { user, dialog, client };
}

/**
 * Returns a form field inside the dialog by its label.
 * @param dialog - The Connections dialog.
 * @param label - Field label.
 */
function field(dialog: HTMLElement, label: string): HTMLInputElement {
  return within(dialog).getByLabelText(label);
}

describe("ConnectionsModal: list", () => {
  test("the Connections menu item is enabled and opens the floating view", async () => {
    const { dialog } = await openConnections();
    expect(dialog).toBeTruthy();
    await waitFor(() => {
      const dropdown = document.querySelector(".ant-dropdown");
      expect(dropdown?.classList.contains("ant-dropdown-hidden")).toBe(true);
    });
  });

  test("lists the user's connections from the users service", async () => {
    const client = createMockUserClient();
    const listSpy = spyOn(client, "listConnections");
    const { dialog } = await openConnections({ client });
    expect(await within(dialog).findByText("Demo Warehouse")).toBeTruthy();
    expect(within(dialog).getByText("demo")).toBeTruthy();
    expect(within(dialog).getByText(DEMO_CONNECTION_SEED.address)).toBeTruthy();
    expect(listSpy).toHaveBeenCalledWith(LOREN.userId);
  });

  test("shows an empty state when the user has no connections", async () => {
    const { dialog } = await openConnections({ as: ANALYST });
    expect(await within(dialog).findByText("No connections yet")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Add connection" })).toBeTruthy();
  });

  test("a load failure shows an error with Retry, and Retry reloads", async () => {
    const client = createMockUserClient();
    const listSpy = spyOn(client, "listConnections").mockRejectedValueOnce(new Error("service down"));
    const { user, dialog } = await openConnections({ client });
    expect(await within(dialog).findByText("Could not load connections.")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Retry" }));
    expect(await within(dialog).findByText("Demo Warehouse")).toBeTruthy();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });
});

describe("ConnectionsModal: add", () => {
  test("+ opens an empty form; Save creates the connection and returns to the list", async () => {
    const client = createMockUserClient();
    const createSpy = spyOn(client, "createConnection");
    const { user, dialog } = await openConnections({ as: ANALYST, client });
    await user.click(await within(dialog).findByRole("button", { name: "Add connection" }));

    expect(field(dialog, "Name").value).toBe("");
    await user.type(field(dialog, "Name"), "Analytics DB");
    await user.type(field(dialog, "Address"), "postgresql://analytics/db");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByText("Analytics DB")).toBeTruthy();
    expect(createSpy).toHaveBeenCalledWith({
      userId: ANALYST.userId,
      name: "Analytics DB",
      environment: "developer",
      address: "postgresql://analytics/db",
    });
    expect(await screen.findByText("Connection saved")).toBeTruthy();
  });

  test("the environment can be changed to any allowed value", async () => {
    const client = createMockUserClient();
    const createSpy = spyOn(client, "createConnection");
    const { user, dialog } = await openConnections({ as: ANALYST, client });
    await user.click(await within(dialog).findByRole("button", { name: "Add connection" }));
    await user.type(field(dialog, "Name"), "Prod");
    await user.type(field(dialog, "Address"), "postgresql://prod/db");

    await user.click(field(dialog, "Environment"));
    await user.click(await screen.findByTitle("production"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ environment: "production" }));
    });
  });

  test("required fields are validated without calling the service", async () => {
    const client = createMockUserClient();
    const createSpy = spyOn(client, "createConnection");
    const { user, dialog } = await openConnections({ as: ANALYST, client });
    await user.click(await within(dialog).findByRole("button", { name: "Add connection" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter a name")).toBeTruthy();
    expect(within(dialog).getByText("Enter an address")).toBeTruthy();
    expect(createSpy).not.toHaveBeenCalled();
  });

  test("a service validation error is shown on the field it names", async () => {
    const client = createMockUserClient();
    spyOn(client, "createConnection").mockRejectedValue(
      new UserServiceError(400, "validation_failed", "address must be a non-empty string", "address"),
    );
    const { user, dialog } = await openConnections({ as: ANALYST, client });
    await user.click(await within(dialog).findByRole("button", { name: "Add connection" }));
    await user.type(field(dialog, "Name"), "X");
    await user.type(field(dialog, "Address"), "y");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("address must be a non-empty string")).toBeTruthy();
    expect(field(dialog, "Name").value).toBe("X");
  });

  test("any other save failure shows an error and keeps the form", async () => {
    const client = createMockUserClient();
    spyOn(client, "createConnection").mockRejectedValue(new Error("network down"));
    const { user, dialog } = await openConnections({ as: ANALYST, client });
    await user.click(await within(dialog).findByRole("button", { name: "Add connection" }));
    await user.type(field(dialog, "Name"), "X");
    await user.type(field(dialog, "Address"), "y");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Could not save the connection. Try again.")).toBeTruthy();
    expect(field(dialog, "Address").value).toBe("y");
  });
});

describe("ConnectionsModal: edit", () => {
  test("selecting a connection swaps to a prefilled edit form; Save updates it", async () => {
    const client = createMockUserClient();
    const updateSpy = spyOn(client, "updateConnection");
    const { user, dialog } = await openConnections({ client });
    await user.click(await within(dialog).findByText("Demo Warehouse"));

    expect(field(dialog, "Name").value).toBe("Demo Warehouse");
    expect(field(dialog, "Address").value).toBe(DEMO_CONNECTION_SEED.address);
    await user.clear(field(dialog, "Name"));
    await user.type(field(dialog, "Name"), "Local Demo");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByText("Local Demo")).toBeTruthy();
    expect(updateSpy).toHaveBeenCalledWith(DEMO_CONNECTION_SEED.id, {
      name: "Local Demo",
      environment: "demo",
      address: DEMO_CONNECTION_SEED.address,
    });
  });

  test("Cancel returns to the list without saving", async () => {
    const client = createMockUserClient();
    const updateSpy = spyOn(client, "updateConnection");
    const { user, dialog } = await openConnections({ client });
    await user.click(await within(dialog).findByText("Demo Warehouse"));
    await user.type(field(dialog, "Name"), " changed");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await within(dialog).findByText("Demo Warehouse")).toBeTruthy();
    expect(within(dialog).queryByLabelText("Name")).toBeNull();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  test("Delete, after confirming, removes the connection", async () => {
    const client = createMockUserClient();
    const deleteSpy = spyOn(client, "deleteConnection");
    const { user, dialog } = await openConnections({ client });
    await user.click(await within(dialog).findByText("Demo Warehouse"));
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Yes, delete" }));

    expect(await within(dialog).findByText("No connections yet")).toBeTruthy();
    expect(deleteSpy).toHaveBeenCalledWith(DEMO_CONNECTION_SEED.id);
  });

  test("closing and reopening starts again at the list", async () => {
    const { user, dialog } = await openConnections();
    await user.click(await within(dialog).findByText("Demo Warehouse"));
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Connections" })).toBeNull();
    });

    await user.click(screen.getByRole("button", { name: /user settings/i }));
    await user.click(await screen.findByRole("menuitem", { name: /connections/i }));
    const reopened = await screen.findByRole("dialog", { name: "Connections" });
    expect(await within(reopened).findByRole("button", { name: "Add connection" })).toBeTruthy();
    expect(within(reopened).queryByLabelText("Name")).toBeNull();
  });
});
