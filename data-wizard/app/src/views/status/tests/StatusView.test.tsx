/** Tests for the dev-only Service Status view. */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, within } from "@testing-library/react";
import { HEALTH_POLL_INTERVAL_MS } from "../../../services/health/useServiceHealth.ts";
import { createMockUserClient } from "../../../services/user/mock-user-client.ts";
import { createMockWarehouseClient } from "../../../services/warehouse/mock-warehouse-client.ts";
import { createMockAgentClient } from "../../../services/agent/mock-agent-client.ts";
import { ENGINEER, renderApp } from "../../../../tests/helpers/helpers.tsx";

/**
 * Returns a service's line.
 * @param serviceName - Display name, e.g. "Users service".
 */
async function serviceRow(serviceName: string): Promise<HTMLElement> {
  const name = await screen.findByText(serviceName);
  const row = name.closest("li");
  if (!row) throw new Error(`${serviceName} line not found`);
  return row;
}

/** Returns the users service line. */
function usersRow(): Promise<HTMLElement> {
  return serviceRow("Users service");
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

  test("20. lists the warehouse service with its users service dependency", async () => {
    renderApp({ route: "/status", signedInAs: ENGINEER });
    const row = await serviceRow("Warehouse service");
    expect(await within(row).findByText("Healthy")).toBeTruthy();
    expect(within(row).getByText("Users service: ok")).toBeTruthy();
    expect(dotStatus(row)).toBe("ant-badge-status-success");
  });

  test("20. a warehouse outage shows one toast and leaves the users service healthy", async () => {
    const warehouseClient = createMockWarehouseClient();
    spyOn(warehouseClient, "checkHealth").mockResolvedValue({ status: "unavailable", usersService: "unknown" });
    renderApp({ route: "/status", signedInAs: ENGINEER, warehouseClient });
    const row = await serviceRow("Warehouse service");
    expect(await within(row).findByText("Unavailable")).toBeTruthy();
    expect(within(row).getByText("Users service: unknown")).toBeTruthy();
    expect(await screen.findByText("Warehouse service is unavailable")).toBeTruthy();
    expect(screen.queryAllByText("Warehouse service is unavailable")).toHaveLength(1);
    expect(await within(await usersRow()).findByText("Healthy")).toBeTruthy();
    expect(screen.queryByText("Users service is unavailable")).toBeNull();
  });

  test("lists the agent service with its users and warehouse service dependencies", async () => {
    renderApp({ route: "/status", signedInAs: ENGINEER });
    const row = await serviceRow("Agent service");
    expect(await within(row).findByText("Healthy")).toBeTruthy();
    expect(within(row).getByText("Users service: ok")).toBeTruthy();
    expect(within(row).getByText("Warehouse service: ok")).toBeTruthy();
    expect(dotStatus(row)).toBe("ant-badge-status-success");
  });

  test("an agent outage shows one toast and leaves the other services healthy", async () => {
    const agentClient = createMockAgentClient();
    spyOn(agentClient, "checkHealth").mockResolvedValue({
      status: "unavailable",
      usersService: "unknown",
      warehouseService: "unknown",
    });
    renderApp({ route: "/status", signedInAs: ENGINEER, agentClient });
    const row = await serviceRow("Agent service");
    expect(await within(row).findByText("Unavailable")).toBeTruthy();
    expect(within(row).getByText("Warehouse service: unknown")).toBeTruthy();
    expect(dotStatus(row)).toBe("ant-badge-status-error");
    expect(await screen.findByText("Agent service is unavailable")).toBeTruthy();
    expect(screen.queryAllByText("Agent service is unavailable")).toHaveLength(1);
    expect(await within(await serviceRow("Warehouse service")).findByText("Healthy")).toBeTruthy();
  });

  test("31. lists the data quality service with its four dependencies", async () => {
    renderApp({ route: "/status", signedInAs: ENGINEER });
    const row = await serviceRow("Data quality service");
    expect(await within(row).findByText("Healthy")).toBeTruthy();
    for (const dependency of ["Database: ok", "Users service: ok", "Warehouse service: ok", "Agent service: ok"]) {
      expect(within(row).getByText(dependency)).toBeTruthy();
    }
  });

  test("lists the transform service with its five dependencies (transform service plan)", async () => {
    renderApp({ route: "/status", signedInAs: ENGINEER });
    const row = await serviceRow("Transform service");
    expect(await within(row).findByText("Healthy")).toBeTruthy();
    for (const dependency of ["Database: ok", "Users service: ok", "Warehouse service: ok", "Data quality service: ok", "Agent service: ok"]) {
      expect(within(row).getByText(dependency)).toBeTruthy();
    }
  });

  test("has no page title (the tab already names the view)", async () => {
    renderApp({ route: "/status", signedInAs: ENGINEER });
    await screen.findByText(/every 5 seconds/i);
    expect(screen.queryByRole("heading", { name: "Service Status" })).toBeNull();
  });

  test("polls every 5 seconds and says so", async () => {
    expect(HEALTH_POLL_INTERVAL_MS).toBe(5_000);
    renderApp({ route: "/status", signedInAs: ENGINEER });
    expect(await screen.findByText(/every 5 seconds/i)).toBeTruthy();
  });
});
