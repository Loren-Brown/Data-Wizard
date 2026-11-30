/** Tests for background health polling and unhealthy toasts. */
import { describe, expect, spyOn, test } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import { describeDependencies, useServiceHealth } from "../useServiceHealth.ts";
import { createMockUserClient } from "../../user/mock-user-client.ts";
import type { UserServiceHealth } from "../../user/types.ts";
import { renderWithProviders } from "../../../../tests/helpers/helpers.tsx";

const OK: UserServiceHealth = { status: "ok", database: "ok" };
const DOWN: UserServiceHealth = { status: "unavailable", database: "unreachable" };

/** Shows the users service state from the hook, polling every `interval` ms. */
function Probe({ interval }: { interval: number }): React.JSX.Element {
  const [users] = useServiceHealth(interval);
  return <div data-testid="state">{users?.state}</div>;
}

/**
 * Builds a mock client whose checkHealth returns each result in turn,
 * repeating the last one.
 * @param results - Health results in order.
 */
function clientWithHealth(...results: UserServiceHealth[]) {
  const client = createMockUserClient();
  let call = 0;
  const spy = spyOn(client, "checkHealth").mockImplementation(() => {
    const result = results[Math.min(call, results.length - 1)] ?? OK;
    call += 1;
    return Promise.resolve(result);
  });
  return { client, spy };
}

/** Number of "is unavailable" toasts currently shown. */
function toastCount(): number {
  return screen.queryAllByText("Users service is unavailable").length;
}

describe("useServiceHealth", () => {
  test("checks immediately, then again on every interval", async () => {
    const { client, spy } = clientWithHealth(OK);
    renderWithProviders(<Probe interval={25} />, { client });
    await waitFor(() => {
      expect(screen.getByTestId("state").textContent).toBe("ok");
    });
    await waitFor(() => {
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(3);
    });
  });

  test("stops polling when unmounted", async () => {
    const { client, spy } = clientWithHealth(OK);
    const { unmount } = renderWithProviders(<Probe interval={20} />, { client });
    await waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });
    unmount();
    const callsAtUnmount = spy.mock.calls.length;
    await Bun.sleep(80);
    expect(spy.mock.calls.length).toBe(callsAtUnmount);
  });

  test("shows a toast when a service goes unhealthy, only once while it stays down", async () => {
    const { client, spy } = clientWithHealth(OK, DOWN);
    renderWithProviders(<Probe interval={20} />, { client });
    await waitFor(() => {
      expect(screen.getByTestId("state").textContent).toBe("unavailable");
    });
    await waitFor(() => {
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(4);
    });
    expect(toastCount()).toBe(1);
    expect(screen.getByText(/database: unreachable/i)).toBeTruthy();
  });

  test("toasts again if the service recovers and then fails again", async () => {
    const { client } = clientWithHealth(DOWN, OK, DOWN);
    renderWithProviders(<Probe interval={20} />, { client });
    await waitFor(() => {
      expect(toastCount()).toBe(2);
    });
  });

  test("describeDependencies lists each dependency for the toast", () => {
    expect(
      describeDependencies([
        { name: "Database", state: "unreachable" },
        { name: "Users service", state: "ok" },
      ]),
    ).toBe("Database: unreachable. Users service: ok. ");
  });

  test("a healthy service never toasts", async () => {
    const { client, spy } = clientWithHealth(OK);
    renderWithProviders(<Probe interval={20} />, { client });
    await waitFor(() => {
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(3);
    });
    expect(toastCount()).toBe(0);
  });
});
