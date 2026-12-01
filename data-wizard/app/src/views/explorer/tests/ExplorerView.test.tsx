/**
 * Tests for the Warehouse Explorer view: the warehouse → schema → table tree
 * on the left, and the auto-loaded sample and columns on the right
 * (warehouse plan cases 21–24, revised for the tree layout).
 */
import { describe, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WarehouseServiceError } from "../../../services/warehouse/http-warehouse-client.ts";
import {
  createMockWarehouseClient,
  DEMO_SCHEMAS,
  DEMO_WAREHOUSE,
} from "../../../services/warehouse/mock-warehouse-client.ts";
import type { Warehouse, WarehouseDescription } from "../../../services/warehouse/types.ts";
import { ANALYST, LOREN, MOBILE_WIDTH, renderApp, setViewportWidth } from "../../../../tests/helpers/helpers.tsx";

/** A second warehouse for Loren. */
const STAGING: Warehouse = {
  warehouseConnectionId: "00000000-0000-4000-8000-0000000000c9",
  name: "Staging",
  environment: "test",
};

/** A mock client where Loren has the demo warehouse and Staging. */
function twoWarehouseClient() {
  return createMockWarehouseClient(new Map([[LOREN.userId, [DEMO_WAREHOUSE, STAGING]]]));
}

/** Waits for the explorer tree to render and returns it. */
function findTree(): Promise<HTMLElement> {
  return screen.findByRole("tree");
}

/**
 * Returns the tree node row (`.ant-tree-treenode`) containing some text.
 * @param tree - The tree.
 * @param text - Exact node title text.
 */
async function findNode(tree: HTMLElement, text: string): Promise<HTMLElement> {
  const title = await within(tree).findByText(text);
  const node = title.closest<HTMLElement>(".ant-tree-treenode");
  if (!node) throw new Error(`No tree node for ${text}`);
  return node;
}

describe("ExplorerView: tree", () => {
  test("21. lists every warehouse as a top-level node with its environment tag", async () => {
    renderApp({ route: "/explorer", signedInAs: LOREN, warehouseClient: twoWarehouseClient() });
    const tree = await findTree();
    // The tab already names the view, so there's no page title.
    expect(screen.queryByRole("heading", { name: "Warehouse Explorer" })).toBeNull();
    expect(within(await findNode(tree, "Demo Warehouse")).getByText("demo")).toBeTruthy();
    expect(within(await findNode(tree, "Staging")).getByText("test")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  test("21. the first warehouse opens automatically, showing its schemas and tables", async () => {
    const warehouseClient = twoWarehouseClient();
    const describeSpy = spyOn(warehouseClient, "describeWarehouse");
    renderApp({ route: "/explorer", signedInAs: LOREN, warehouseClient });
    const tree = await findTree();
    expect(await within(tree).findByText("movie")).toBeTruthy();
    expect(within(tree).getByText("movies")).toBeTruthy();
    expect(within(tree).getByText("ratings")).toBeTruthy();
    expect(describeSpy).toHaveBeenCalledTimes(1);
    expect(describeSpy).toHaveBeenCalledWith(DEMO_WAREHOUSE.warehouseConnectionId, "original");
  });

  test("21. expanding another warehouse loads its description once", async () => {
    const user = userEvent.setup();
    const warehouseClient = twoWarehouseClient();
    const describeSpy = spyOn(warehouseClient, "describeWarehouse").mockImplementation((id) =>
      Promise.resolve(
        id === STAGING.warehouseConnectionId
          ? { ...STAGING, schemas: [{ name: "staging_only", tables: [] }] }
          : { ...DEMO_WAREHOUSE, schemas: DEMO_SCHEMAS },
      ),
    );
    renderApp({ route: "/explorer", signedInAs: LOREN, warehouseClient });
    const tree = await findTree();
    await within(tree).findByText("movie");

    await user.click(within(await findNode(tree, "Staging")).getByText("Staging"));
    expect(await within(tree).findByText("staging_only")).toBeTruthy();
    expect(describeSpy).toHaveBeenLastCalledWith(STAGING.warehouseConnectionId, "original");

    // Collapse and expand again: no second request.
    await user.click(within(await findNode(tree, "Staging")).getByText("Staging"));
    await user.click(within(await findNode(tree, "Staging")).getByText("Staging"));
    expect(describeSpy.mock.calls.filter(([id]) => id === STAGING.warehouseConnectionId)).toHaveLength(1);
  });

  test("24. an unavailable warehouse shows its error in the tree, with Retry", async () => {
    const user = userEvent.setup();
    const warehouseClient = twoWarehouseClient();
    let failures = 1;
    spyOn(warehouseClient, "describeWarehouse").mockImplementation(() => {
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(
          new WarehouseServiceError(502, "warehouse_unavailable", "Warehouse unavailable: connection refused"),
        );
      }
      return Promise.resolve({ ...DEMO_WAREHOUSE, schemas: DEMO_SCHEMAS });
    });
    renderApp({ route: "/explorer", signedInAs: LOREN, warehouseClient });
    const tree = await findTree();
    expect(await within(tree).findByText("Warehouse unavailable: connection refused")).toBeTruthy();
    expect(within(tree).getByText("Staging")).toBeTruthy();

    await user.click(within(tree).getByRole("button", { name: "Retry" }));
    expect(await within(tree).findByText("movie")).toBeTruthy();
    expect(within(tree).queryByText("Warehouse unavailable: connection refused")).toBeNull();
  });

  test("24. a user with no warehouses sees the empty state", async () => {
    renderApp({ route: "/explorer", signedInAs: ANALYST });
    expect(await screen.findByText("No warehouses: add one in Connections")).toBeTruthy();
    expect(screen.queryByRole("tree")).toBeNull();
  });

  test("24. a failure to list warehouses shows an error", async () => {
    const warehouseClient = createMockWarehouseClient();
    spyOn(warehouseClient, "listWarehouses").mockRejectedValue(
      new WarehouseServiceError(0, "network_error", "Warehouse service unreachable"),
    );
    renderApp({ route: "/explorer", signedInAs: LOREN, warehouseClient });
    expect(await screen.findByText("Warehouse service unreachable")).toBeTruthy();
  });

  test("edge: a slow reply for one warehouse never shows under another", async () => {
    const user = userEvent.setup();
    const warehouseClient = twoWarehouseClient();
    let releaseDemo: (value: WarehouseDescription) => void = () => undefined;
    spyOn(warehouseClient, "describeWarehouse").mockImplementation((id) =>
      id === DEMO_WAREHOUSE.warehouseConnectionId
        ? new Promise((resolve) => {
            releaseDemo = resolve;
          })
        : Promise.resolve({ ...STAGING, schemas: [{ name: "staging_only", tables: [] }] }),
    );
    renderApp({ route: "/explorer", signedInAs: LOREN, warehouseClient });
    const tree = await findTree();
    await user.click(within(await findNode(tree, "Staging")).getByText("Staging"));
    expect(await within(tree).findByText("staging_only")).toBeTruthy();

    releaseDemo({ ...DEMO_WAREHOUSE, schemas: DEMO_SCHEMAS });
    expect(await within(tree).findByText("movie")).toBeTruthy();
    // Each warehouse's schemas sit under that warehouse's own node.
    const staging = (await findNode(tree, "staging_only")).previousElementSibling;
    expect(staging?.textContent).toContain("Staging");
  });
});

describe("ExplorerView: sample panel", () => {
  test("shows a prompt until a table is selected", async () => {
    renderApp({ route: "/explorer", signedInAs: LOREN });
    await within(await findTree()).findByText("movies");
    expect(screen.getByText("Select a table to see a data sample.")).toBeTruthy();
  });

  test("23. selecting a table loads its sample right away, with NULL for missing values", async () => {
    const user = userEvent.setup();
    const { warehouseClient } = renderApp({ route: "/explorer", signedInAs: LOREN });
    const sampleSpy = spyOn(warehouseClient, "sampleData");
    const tree = await findTree();
    await user.click(await within(tree).findByText("movies"));

    const sample = await screen.findByRole("table", { name: "Sample of movie.movies" });
    expect(await within(sample).findByText("Toy Story (1995)")).toBeTruthy();
    expect(within(sample).getByText("NULL")).toBeTruthy();
    expect(sampleSpy).toHaveBeenCalledWith({
      warehouseConnectionId: DEMO_WAREHOUSE.warehouseConnectionId,
      schema: "movie",
      table: "movies",
      sampleLimit: 25,
      view: "original",
    });
    expect(screen.queryByRole("button", { name: "View data" })).toBeNull();
  });

  test("23. changing the sample size reloads with the new limit", async () => {
    const user = userEvent.setup();
    const { warehouseClient } = renderApp({ route: "/explorer", signedInAs: LOREN });
    const sampleSpy = spyOn(warehouseClient, "sampleData");
    await user.click(await within(await findTree()).findByText("movies"));
    await screen.findByText("Toy Story (1995)");

    const size = screen.getByRole("spinbutton", { name: "Sample size" });
    await user.clear(size);
    await user.type(size, "1");
    await waitFor(() => {
      expect(sampleSpy).toHaveBeenLastCalledWith(expect.objectContaining({ sampleLimit: 1 }));
    });
    await waitFor(() => {
      expect(screen.queryByText("Jumanji (1995)")).toBeNull();
    });
    expect(screen.getByText("Toy Story (1995)")).toBeTruthy();
  });

  test("Reload requests the sample again", async () => {
    const user = userEvent.setup();
    const { warehouseClient } = renderApp({ route: "/explorer", signedInAs: LOREN });
    const sampleSpy = spyOn(warehouseClient, "sampleData");
    await user.click(await within(await findTree()).findByText("movies"));
    await screen.findByText("Toy Story (1995)");
    await user.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => {
      expect(sampleSpy).toHaveBeenCalledTimes(2);
    });
  });

  test("22. the Columns tab lists name, type, nullable, and primary key", async () => {
    const user = userEvent.setup();
    renderApp({ route: "/explorer", signedInAs: LOREN });
    await user.click(await within(await findTree()).findByText("movies"));
    await user.click(await screen.findByRole("tab", { name: "Columns" }));

    const columns = await screen.findByRole("table", { name: "Columns of movie.movies" });
    const idRow = within(columns).getByText("movie_id").closest("tr");
    if (!idRow) throw new Error("movie_id row missing");
    expect(within(idRow).getByText("integer")).toBeTruthy();
    expect(within(idRow).getByText("Primary key")).toBeTruthy();
    expect(within(idRow).getByText("No")).toBeTruthy();
  });

  test("selecting another table swaps the sample", async () => {
    const user = userEvent.setup();
    renderApp({ route: "/explorer", signedInAs: LOREN });
    const tree = await findTree();
    await user.click(await within(tree).findByText("movies"));
    await screen.findByText("Toy Story (1995)");
    await user.click(within(tree).getByText("ratings"));
    expect(await screen.findByRole("table", { name: "Sample of movie.ratings" })).toBeTruthy();
    expect(await screen.findByText("4.5")).toBeTruthy();
    expect(screen.queryByText("Toy Story (1995)")).toBeNull();
  });

  test("the Sample and Columns tabs stay pinned: only the tab content scrolls", async () => {
    const user = userEvent.setup();
    renderApp({ route: "/explorer", signedInAs: LOREN });
    await user.click(await within(await findTree()).findByText("movies"));
    await screen.findByText("Toy Story (1995)");

    const tabList = screen.getByRole("tablist");
    const scroller = screen.getByRole("tabpanel").closest<HTMLElement>(".ant-tabs-body");
    expect(scroller?.style.overflow).toBe("auto");
    // Without a bounded height the scroller grows with the table and never
    // scrolls; it must fill antd's sized wrapper (.ant-tabs-body-holder).
    expect(scroller?.style.height).toBe("100%");
    expect(scroller?.parentElement?.classList.contains("ant-tabs-body-holder")).toBe(true);
    expect(scroller?.contains(tabList)).toBe(false);
    const cardBody = tabList.closest<HTMLElement>(".ant-card-body");
    expect(cardBody?.style.overflow).toBe("hidden");
  });

  test("a failed sample shows the service's message", async () => {
    const user = userEvent.setup();
    const { warehouseClient } = renderApp({ route: "/explorer", signedInAs: LOREN });
    spyOn(warehouseClient, "sampleData").mockRejectedValue(
      new WarehouseServiceError(502, "warehouse_unavailable", "Warehouse unavailable: query timed out"),
    );
    await user.click(await within(await findTree()).findByText("movies"));
    expect(await screen.findByText("Warehouse unavailable: query timed out")).toBeTruthy();
  });
});

/**
 * Swipes across an element with touch events.
 * @param element - Swipe target.
 * @param dx - Horizontal movement (positive = right).
 * @param dy - Vertical movement.
 */
function swipe(element: HTMLElement, dx: number, dy: number): void {
  fireEvent.touchStart(element, { touches: [{ clientX: 20, clientY: 300 }] });
  fireEvent.touchEnd(element, { changedTouches: [{ clientX: 20 + dx, clientY: 300 + dy }] });
}

describe("ExplorerView: layout", () => {
  test("desktop shows the tree and the sample side by side (1/3 and 2/3)", async () => {
    renderApp({ route: "/explorer", signedInAs: LOREN });
    const tree = await findTree();
    const treeColumn = tree.closest(".ant-col");
    const sampleColumn = (await screen.findByText("Select a table to see a data sample.")).closest(".ant-col");
    expect(treeColumn?.classList.contains("ant-col-8")).toBe(true);
    expect(sampleColumn?.classList.contains("ant-col-16")).toBe(true);
  });
});

describe("ExplorerView: mobile", () => {
  /**
   * Renders the explorer at phone width and selects movie.movies.
   * @returns The user-event instance.
   */
  async function openTableOnMobile(): Promise<ReturnType<typeof userEvent.setup>> {
    setViewportWidth(MOBILE_WIDTH);
    const user = userEvent.setup();
    renderApp({ route: "/explorer", signedInAs: LOREN });
    expect(screen.queryByText("Select a table to see a data sample.")).toBeNull();
    await user.click(await within(await findTree()).findByText("movies"));
    expect(await screen.findByText("Toy Story (1995)")).toBeTruthy();
    return user;
  }

  test("selecting a table swaps the tree for the sample viewer", async () => {
    await openTableOnMobile();
    expect(screen.queryByRole("tree")).toBeNull();
    expect(screen.getByRole("table", { name: "Sample of movie.movies" })).toBeTruthy();
  });

  test("swiping right returns to the tree, keeping the table selected", async () => {
    await openTableOnMobile();
    swipe(screen.getByTestId("explorer-sample-pane"), 120, 10);
    const tree = await findTree();
    const node = (await within(tree).findByText("movies")).closest(".ant-tree-treenode");
    expect(node?.classList.contains("ant-tree-treenode-selected")).toBe(true);
  });

  test("a short or mostly vertical swipe does nothing", async () => {
    await openTableOnMobile();
    const pane = screen.getByTestId("explorer-sample-pane");
    swipe(pane, 30, 0);
    swipe(pane, 80, 200);
    swipe(pane, -150, 0);
    expect(screen.queryByRole("tree")).toBeNull();
  });

  test("the Back button returns to the tree", async () => {
    const user = await openTableOnMobile();
    await user.click(screen.getByRole("button", { name: "Back to tree" }));
    expect(await findTree()).toBeTruthy();
  });

  test("desktop has no Back button", async () => {
    const user = userEvent.setup();
    renderApp({ route: "/explorer", signedInAs: LOREN });
    await user.click(await within(await findTree()).findByText("movies"));
    await screen.findByText("Toy Story (1995)");
    expect(screen.queryByRole("button", { name: "Back to tree" })).toBeNull();
  });
});
