/**
 * Tests for data quality in the Warehouse Explorer: loading stored results,
 * right-click Evaluate on tables and columns, spinners, colours, hover
 * details, errors (data quality plan cases 25–30).
 */
import { describe, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DataQualityServiceError } from "../../../services/data-quality/errors.ts";
import { createMockDataQualityClient } from "../../../services/data-quality/mock-data-quality-client.ts";
import { DEMO_WAREHOUSE } from "../../../services/warehouse/mock-warehouse-client.ts";
import { NOT_CONFIGURED_MESSAGE } from "../../../state/QualityContext.tsx";
import { LOREN, renderApp } from "../../../../tests/helpers/helpers.tsx";
import { qualityColor } from "../quality.tsx";

const MOVIES = { warehouseConnectionId: DEMO_WAREHOUSE.warehouseConnectionId, schema: "movie", table: "movies" };

/**
 * Renders the Explorer and opens a table.
 * @param dataQualityClient - Client to use.
 * @param table - Table to open.
 */
async function openTable(dataQualityClient = createMockDataQualityClient(), table = "movies") {
  const user = userEvent.setup();
  renderApp({ route: "/explorer", signedInAs: LOREN, dataQualityClient });
  const tree = await screen.findByRole("tree");
  await user.click(await within(tree).findByText(table));
  await screen.findByRole("table", { name: `Sample of movie.${table}` });
  return { user, tree, dataQualityClient };
}

/**
 * The quality label of a column in the Sample header.
 * @param column - Column name.
 */
function sampleHeaderLabel(column: string): HTMLElement {
  const sample = screen.getByRole("table", { name: /^Sample of / });
  const label = sample.querySelector<HTMLElement>(`thead [data-quality-column="${column}"]`);
  if (!label) throw new Error(`No header label for ${column}`);
  return label;
}

/**
 * Right-clicks an element and chooses Evaluate.
 * @param user - user-event instance.
 * @param element - What to right-click.
 */
async function evaluateFrom(user: ReturnType<typeof userEvent.setup>, element: HTMLElement): Promise<void> {
  fireEvent.contextMenu(element);
  await user.click(await screen.findByRole("menuitem", { name: "Evaluate" }));
}

describe("quality colours", () => {
  test("3. bands: 0 green, above 0 and below 5 yellow, 5 or more red", () => {
    expect(qualityColor(0)).toBe("green");
    expect(qualityColor(0.5)).toBe("yellow");
    expect(qualityColor(4.9)).toBe("yellow");
    expect(qualityColor(5)).toBe("red");
  });
});

describe("ExplorerView: data quality", () => {
  test("25. opening a table loads stored results and colours its columns, without starting a check", async () => {
    const client = createMockDataQualityClient();
    await client.evaluateTable(MOVIES);
    const evaluate = spyOn(client, "evaluateTable");
    await openTable(client);
    await waitFor(() => {
      expect(sampleHeaderLabel("genres").dataset.qualityColor).toBe("yellow");
    });
    expect(sampleHeaderLabel("title").dataset.qualityColor).toBe("green");
    expect(evaluate).not.toHaveBeenCalled();
  });

  test("26. right-click a table → Evaluate: spinners on the table and every column, then colours", async () => {
    const client = createMockDataQualityClient({ delayMs: 150 });
    const { user, tree } = await openTable(client);
    expect(sampleHeaderLabel("genres").dataset.qualityColor).toBeUndefined();

    await evaluateFrom(user, within(tree).getByText("movies"));
    expect(await within(tree).findByLabelText("Evaluating movies")).toBeTruthy();
    expect(screen.getAllByLabelText("Evaluating genres").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Evaluating title").length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(sampleHeaderLabel("genres").dataset.qualityColor).toBe("yellow");
    });
    expect(sampleHeaderLabel("movie_id").dataset.qualityColor).toBe("green");
    expect(within(tree).queryByLabelText("Evaluating movies")).toBeNull();
  });

  test("27. right-click a Sample column header → Evaluate checks only that column", async () => {
    const client = createMockDataQualityClient({ delayMs: 100 });
    const columnSpy = spyOn(client, "evaluateColumn");
    const { user } = await openTable(client, "ratings");
    await evaluateFrom(user, sampleHeaderLabel("rating"));
    expect(await screen.findAllByLabelText("Evaluating rating")).toBeTruthy();
    expect(screen.queryAllByLabelText("Evaluating user_id")).toHaveLength(0);
    await waitFor(() => {
      expect(sampleHeaderLabel("rating").dataset.qualityColor).toBe("red");
    });
    expect(sampleHeaderLabel("user_id").dataset.qualityColor).toBeUndefined();
    expect(columnSpy).toHaveBeenCalledWith({ ...MOVIES, table: "ratings", column: "rating" });
  });

  test("27. the Columns tab shows status tags and supports Evaluate on a row", async () => {
    const { user } = await openTable();
    await user.click(screen.getByRole("tab", { name: "Columns" }));
    const columns = await screen.findByRole("table", { name: "Columns of movie.movies" });
    expect(within(columns).getAllByText("Not checked")).toHaveLength(3);
    const label = columns.querySelector<HTMLElement>('[data-quality-column="genres"]');
    if (!label) throw new Error("no genres label");
    await evaluateFrom(user, label);
    expect(await within(columns).findByText("1.5 / 5")).toBeTruthy();
  });

  test("28. hovering a checked column shows its issues, weights, and attributes", async () => {
    const client = createMockDataQualityClient();
    await client.evaluateTable(MOVIES);
    const { user } = await openTable(client);
    await waitFor(() => {
      expect(sampleHeaderLabel("genres").dataset.qualityColor).toBe("yellow");
    });
    await user.hover(sampleHeaderLabel("genres"));
    const popover = (await screen.findByText("genres: data quality")).closest<HTMLElement>(".ant-popover");
    if (!popover) throw new Error("no popover");
    expect(within(popover).getByText("Should be its own table")).toBeTruthy();
    expect(within(popover).getByText("+1.5")).toBeTruthy();
    expect(within(popover).getByText("Quality 1.5 / 5")).toBeTruthy();
    expect(within(popover).getByText(/Adventure\|Animation\|Children/)).toBeTruthy();
  });

  test("29. Evaluate while the same check runs does nothing", async () => {
    const client = createMockDataQualityClient({ delayMs: 200 });
    const tableSpy = spyOn(client, "evaluateTable");
    const { user, tree } = await openTable(client);
    await evaluateFrom(user, within(tree).getByText("movies"));
    await evaluateFrom(user, within(tree).getByText("movies"));
    await waitFor(() => {
      expect(sampleHeaderLabel("genres").dataset.qualityColor).toBe("yellow");
    });
    expect(tableSpy).toHaveBeenCalledTimes(1);
  });

  test("29. a failure shows a toast; no saved key shows how to set one", async () => {
    const client = createMockDataQualityClient();
    const { user, tree } = await openTable(client);
    client.failNext = new DataQualityServiceError(504, "evaluation_timeout", "The check did not finish within 120 seconds");
    await evaluateFrom(user, within(tree).getByText("movies"));
    expect(await screen.findByText("Evaluation failed: The check did not finish within 120 seconds")).toBeTruthy();

    client.failNext = new DataQualityServiceError(409, "agent_not_configured", "Save an API key first");
    await evaluateFrom(user, within(tree).getByText("movies"));
    expect(await screen.findByText(NOT_CONFIGURED_MESSAGE)).toBeTruthy();
    expect(NOT_CONFIGURED_MESSAGE).toContain("user settings → Open Router Key");
    expect(sampleHeaderLabel("genres").dataset.qualityColor).toBeUndefined();
  });

  test("30. a check for a table the user has left fills the cache without disturbing the open table", async () => {
    const client = createMockDataQualityClient({ delayMs: 150 });
    const { user, tree } = await openTable(client);
    await evaluateFrom(user, within(tree).getByText("movies"));
    await user.click(within(tree).getByText("ratings"));
    await screen.findByRole("table", { name: "Sample of movie.ratings" });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(sampleHeaderLabel("rating").dataset.qualityColor).toBeUndefined();

    await user.click(within(tree).getByText("movies"));
    await screen.findByRole("table", { name: "Sample of movie.movies" });
    await waitFor(() => {
      expect(sampleHeaderLabel("genres").dataset.qualityColor).toBe("yellow");
    });
  });
});
