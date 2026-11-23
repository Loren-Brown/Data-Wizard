import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { healthyRoutes, json, mockFetch } from "../../test/fetch-mock";
import { StatusPage } from "./StatusPage";

afterEach(cleanup);

describe("StatusPage", () => {
  test("renders one row per service", async () => {
    mockFetch(healthyRoutes());
    render(<StatusPage />);
    for (const name of ["agent", "trino", "user", "warehouse", "data-quality"]) {
      expect(await screen.findByText(name)).toBeDefined();
    }
    await waitFor(() => expect(screen.getAllByText("Healthy")).toHaveLength(5));
  });

  test("shows Unreachable for failing services and Degraded with the dependency error", async () => {
    const routes = healthyRoutes();
    delete routes["/api/user/health"];
    routes["/api/warehouse/health"] = () =>
      json(
        {
          status: "degraded",
          service: "warehouse",
          dependencies: { postgres: { status: "down", error: "connection refused" } },
        },
        503,
      );
    mockFetch(routes);
    render(<StatusPage />);
    expect(await screen.findByText("Unreachable")).toBeDefined();
    expect(await screen.findByText("Degraded")).toBeDefined();
    expect(await screen.findByText("postgres: connection refused")).toBeDefined();
    expect(screen.getAllByText("Healthy")).toHaveLength(3);
  });
});
