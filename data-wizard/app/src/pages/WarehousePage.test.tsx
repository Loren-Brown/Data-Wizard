import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { healthyRoutes, json, mockFetch } from "../../test/fetch-mock";
import { WarehousePage } from "./WarehousePage";

afterEach(cleanup);

const menuItem = (name: string) => screen.findByRole("menuitem", { name });

async function pick(name: string) {
  const item = await menuItem(name);
  await act(async () => {
    fireEvent.click(item);
  });
}

describe("WarehousePage", () => {
  test("lists all warehouses in the sidebar menu", async () => {
    mockFetch(healthyRoutes());
    render(<WarehousePage />);
    for (const name of [
      "Local Postgres (Mock Warehouse)",
      "Snowflake (Production)",
      "BigQuery (Analytics)",
      "Redshift (Legacy)",
    ]) {
      expect(await menuItem(name)).toBeDefined();
    }
  });

  test("each sidebar item shows its warehouse's status dot", async () => {
    mockFetch(healthyRoutes());
    render(<WarehousePage />);
    const local = await menuItem("Local Postgres (Mock Warehouse)");
    const snowflake = await menuItem("Snowflake (Production)");
    await waitFor(() => expect(local.querySelector(".ant-badge-status-success")).not.toBeNull());
    await waitFor(() => expect(snowflake.querySelector(".ant-badge-status-error")).not.toBeNull());
  });

  test("prompts to select a warehouse before one is chosen", async () => {
    mockFetch(healthyRoutes());
    render(<WarehousePage />);
    expect(await screen.findByText("Select a warehouse to browse its schemas and tables")).toBeDefined();
  });

  test("selecting the real warehouse shows Online, a breadcrumb, and its schemas and tables", async () => {
    mockFetch(healthyRoutes());
    render(<WarehousePage />);
    await pick("Local Postgres (Mock Warehouse)");
    expect(await screen.findByText(/Online/)).toBeDefined();
    expect(screen.getByText("Local Postgres (Mock Warehouse)", { selector: ".ant-breadcrumb *" })).toBeDefined();
    expect(await screen.findByText("raw_employee")).toBeDefined();
    expect(await screen.findByText("messy_employee_dataset")).toBeDefined();
    expect(screen.getByText("raw_movielens")).toBeDefined();
  });

  test("selecting a fake warehouse shows Offline and an unavailable alert", async () => {
    mockFetch(healthyRoutes());
    render(<WarehousePage />);
    await pick("Snowflake (Production)");
    expect(await screen.findByText("Offline")).toBeDefined();
    expect(await screen.findByText("Warehouse unavailable")).toBeDefined();
    expect(screen.queryByRole("tree")).toBeNull();
  });

  test("switching warehouses shows the new status without waiting for the next poll", async () => {
    mockFetch(healthyRoutes());
    render(<WarehousePage pollIntervalMs={60_000} />);
    await pick("Local Postgres (Mock Warehouse)");
    expect(await screen.findByText(/Online/)).toBeDefined();
    await pick("Snowflake (Production)");
    expect(await screen.findByText("Offline", {}, { timeout: 500 })).toBeDefined();
  });

  test("status updates on the next poll", async () => {
    let online = false;
    const routes = healthyRoutes();
    routes["/api/warehouse/warehouses/local-postgres/status"] = () =>
      json(
        online
          ? { id: "local-postgres", status: "online", checkedAt: "", latencyMs: 2 }
          : { id: "local-postgres", status: "offline", checkedAt: "", error: "connection refused" },
      );
    mockFetch(routes);
    render(<WarehousePage pollIntervalMs={50} />);
    await pick("Local Postgres (Mock Warehouse)");
    expect(await screen.findByText("Offline")).toBeDefined();
    online = true;
    expect(await screen.findByText(/Online/)).toBeDefined();
    expect(await screen.findByText("raw_employee")).toBeDefined();
  });
});
