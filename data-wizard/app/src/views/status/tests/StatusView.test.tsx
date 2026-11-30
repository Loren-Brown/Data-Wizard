/** Tests for the dev-only Service Status view. */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, within } from "@testing-library/react";
import { HEALTH_POLL_INTERVAL_MS } from "../../../services/health/useServiceHealth.ts";
import { createMockUserClient } from "../../../services/user/mock-user-client.ts";
import { ENGINEER, renderApp } from "../../../../test/helpers.tsx";

/** Returns the users service line. */
async function usersRow(): Promise<HTMLElement> {
  const name = await screen.findByText("Users service");
  const row = name.closest("li");
  if (!row) throw new Error("Users service line not found");
  return row;
}

/**
 * Returns the colour class of the dot at the start of a line.
 * @param row - The service's list item.
 */
function dotStatus(row: HTMLElement): string | undefined {
  const dot = row.querySelector(".ant-badge-status-dot");
  return [...(dot?.classList ?? [])].find((name) => /^ant-badge-status-(success|error|processing)$/.test(name));
}

describe("StatusView", () => {
  test("lists the users service as healthy when its health check passes", async () => {
    renderApp({ route: "/status", signedInAs: ENGINEER });
    const row = await usersRow();
    expect(await within(row).findByText("Healthy")).toBeTruthy();
    expect(within(row).getByText("Database: ok")).toBeTruthy();
    expect(within(row).getByText(/checked at/i)).toBeTruthy();
    expect(dotStatus(row)).toBe("ant-badge-status-success");
  });

  test("each service is a single line that starts with its status dot", async () => {
    renderApp({ route: "/status", signedInAs: ENGINEER });
    const row = await usersRow();
    await within(row).findByText("Healthy");
    const line = row.firstElementChild;
    expect(line?.firstElementChild?.querySelector(".ant-badge-status-dot")).toBeTruthy();
    expect(row.querySelector(".ant-list-item-meta")).toBeNull();
  });

  test("shows unavailable and a toast when the users service is down", async () => {
    const client = createMockUserClient();
    spyOn(client, "checkHealth").mockResolvedValue({ status: "unavailable", database: "unreachable" });
    renderApp({ route: "/status", signedInAs: ENGINEER, client });
    const row = await usersRow();
    expect(await within(row).findByText("Unavailable")).toBeTruthy();
    expect(within(row).getByText("Database: unreachable")).toBeTruthy();
    expect(dotStatus(row)).toBe("ant-badge-status-error");
    expect(await screen.findByText("Users service is unavailable")).toBeTruthy();
  });

  test("polls every 5 seconds and says so", async () => {
    expect(HEALTH_POLL_INTERVAL_MS).toBe(5_000);
    renderApp({ route: "/status", signedInAs: ENGINEER });
    expect(await screen.findByText(/every 5 seconds/i)).toBeTruthy();
  });
});
