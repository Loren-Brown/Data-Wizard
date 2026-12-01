/**
 * Tests for transforms in the Warehouse Explorer: the Original / Virtual
 * toggle, right-click Fix, the draft banner and tree buttons (Approve,
 * Rollback), Reset, Export, the virtual styling, quality dots hidden in the
 * virtual view, and no SQL anywhere (transform service plan).
 */
import { describe, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMockDataQualityClient } from "../../../services/data-quality/mock-data-quality-client.ts";
import { createMockTransformClient } from "../../../services/transform/mock-transform-client.ts";
import type { ExportFile } from "../../../services/transform/types.ts";
import { LOREN, renderApp } from "../../../../tests/helpers/helpers.tsx";

type User = ReturnType<typeof userEvent.setup>;

/**
 * Renders the Explorer, opens movie.movies, and evaluates it (so Fix has issues to fix).
 * @param options - Transform client delay.
 * @param options.fixDelayMs - How long the mock fix takes.
 */
async function openEvaluatedMovies(options: { fixDelayMs?: number } = {}) {
  const user = userEvent.setup();
  const transformClient = createMockTransformClient();
  transformClient.delayMs = options.fixDelayMs ?? 0;
  const files: ExportFile[] = [];
  renderApp({
    route: "/explorer",
    signedInAs: LOREN,
    dataQualityClient: createMockDataQualityClient(),
    transformClient,
    download: (file) => files.push(file),
  });
  const tree = await screen.findByRole("tree");
  await user.click(await within(tree).findByText("movies"));
  await screen.findByRole("table", { name: "Sample of movie.movies" });
  fireEvent.contextMenu(within(tree).getByText("movies"));
  await user.click(await screen.findByRole("menuitem", { name: "Evaluate" }));
  await waitFor(() => {
    expect(screen.getByRole("table", { name: "Sample of movie.movies" }).querySelector('[data-quality-color="yellow"]')).toBeTruthy();
  });
  return { user, tree, transformClient, files };
}

/**
 * Right-clicks an element and chooses a menu item.
 * @param user - user-event instance.
 * @param element - What to right-click.
 * @param item - Menu item name.
 */
async function choose(user: User, element: HTMLElement, item: string): Promise<void> {
  fireEvent.contextMenu(element);
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

/**
 * Runs a fix on movie.movies from the tree and waits for the draft.
 * @param user - user-event instance.
 * @param tree - The tree.
 */
async function fixMovies(user: User, tree: HTMLElement): Promise<void> {
  await choose(user, within(tree).getByText("movies"), "Fix");
  expect(await screen.findByText(/^Draft fix for Demo Warehouse: movie\.movies/)).toBeTruthy();
}

/** The Original / Virtual toggle's selected option. */
function selectedView(): string {
  const toggle = screen.getByRole("radiogroup", { name: "Warehouse view" });
  return within(toggle).getByRole("radio", { checked: true }).closest("label")?.textContent ?? "";
}

describe("ExplorerView: the Original / Virtual toggle", () => {
  test("sits on the right of the tree header and is greyed out until a virtual table exists", async () => {
    renderApp({ route: "/explorer", signedInAs: LOREN });
    const tree = await screen.findByRole("tree");
    await within(tree).findByText("movies");
    const toggle = screen.getByRole("radiogroup", { name: "Warehouse view" });
    expect(toggle.closest(".ant-card-head")?.textContent).toContain("Warehouses");
    expect(toggle.closest(".ant-card-extra")).toBeTruthy();
    expect(selectedView()).toBe("Original");
    expect(within(toggle).getByRole("radio", { name: "Virtual" }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryAllByTestId("virtual-tag")).toHaveLength(0);
    expect(tree.closest<HTMLElement>(".ant-card")?.style.outline).toBe("");
  });

  test("a draft enables it: Virtual adds a yellow tag and outline to the tree and the table; Original removes them", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    const toggle = screen.getByRole("radiogroup", { name: "Warehouse view" });
    expect(within(toggle).getByRole("radio", { name: "Virtual" }).hasAttribute("disabled")).toBe(false);
    expect(selectedView()).toBe("Virtual");
    const treeCard = tree.closest<HTMLElement>(".ant-card");
    const sampleCard = (await screen.findByRole("table", { name: "Sample of movie.movies_virtual" })).closest<HTMLElement>(".ant-card");
    for (const card of [treeCard, sampleCard]) {
      const tag = card?.querySelector<HTMLElement>(".ant-card-head [data-testid='virtual-tag']");
      expect(tag?.textContent).toBe("Virtual");
      expect(tag?.className).toContain("ant-tag-gold");
      // A 2px solid outline (happy-dom may reorder the shorthand).
      expect(card?.style.outline).toContain("solid");
      expect(card?.style.outline).toContain("2px");
      // No blue tint any more.
      expect(card?.style.background).toBe("");
    }

    await user.click(screen.getByText("Original"));
    expect(await within(tree).findByText("movies")).toBeTruthy();
    expect(screen.queryAllByTestId("virtual-tag")).toHaveLength(0);
    expect(tree.closest<HTMLElement>(".ant-card")?.style.outline).toBe("");
  });

  test("rolling back the last change greys it out again and shows the original", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    await user.click(await within(tree).findByRole("button", { name: "Roll back movies_virtual" }));
    await waitFor(() => {
      expect(within(screen.getByRole("radiogroup", { name: "Warehouse view" })).getByRole("radio", { name: "Virtual" }).hasAttribute("disabled")).toBe(true);
    });
    expect(selectedView()).toBe("Original");
    expect(await within(tree).findByText("movies")).toBeTruthy();
  });
});

describe("ExplorerView: Fix", () => {
  test("Fix is disabled until the table's issues are known to exist", async () => {
    const user = userEvent.setup();
    renderApp({ route: "/explorer", signedInAs: LOREN, dataQualityClient: createMockDataQualityClient() });
    const tree = await screen.findByRole("tree");
    await user.click(await within(tree).findByText("movies"));
    await screen.findByRole("table", { name: "Sample of movie.movies" });
    fireEvent.contextMenu(within(tree).getByText("movies"));
    const fix = await screen.findByRole("menuitem", { name: "Fix" });
    await waitFor(() => {
      expect(fix.getAttribute("aria-disabled")).toBe("true");
    });
  });

  test("right-click → Fix: a spinner, then the draft in Virtual mode, with the selection following the table", async () => {
    const { user, tree } = await openEvaluatedMovies({ fixDelayMs: 150 });
    await choose(user, within(tree).getByText("movies"), "Fix");
    expect(await screen.findByLabelText("Fixing movies")).toBeTruthy();

    expect(await screen.findByText("Values in movie.movies are trimmed and use one spelling.")).toBeTruthy();
    expect(selectedView()).toBe("Virtual");
    expect(await within(tree).findByText("movies_virtual")).toBeTruthy();
    expect(within(tree).queryByText("movies")).toBeNull();
    expect(await screen.findByRole("table", { name: "Sample of movie.movies_virtual" })).toBeTruthy();
    expect(screen.queryByLabelText("Fixing movies")).toBeNull();
  });

  test("while a fix runs, the whole data preview shows a spinner naming what's being fixed", async () => {
    const { user, tree } = await openEvaluatedMovies({ fixDelayMs: 150 });
    await choose(user, within(tree).getByText("movies"), "Fix");
    const busy = await screen.findByText("Fixing movie.movies… this can take a few minutes.");
    // The spinner covers the preview: the sample table is inside it.
    const preview = busy.closest<HTMLElement>("[data-testid='sample-preview']");
    expect(preview?.querySelector("table")).toBeTruthy();
    expect(preview?.querySelector(".ant-spin-spinning")).toBeTruthy();
    // When the draft is ready the spinner stops (antd keeps the hidden text in the DOM).
    await screen.findByText(/^Draft fix for Demo Warehouse/);
    expect(screen.getByTestId("sample-preview").querySelector(".ant-spin-spinning")).toBeNull();
  });

  test("a column fix names the column in the preview spinner", async () => {
    const { user } = await openEvaluatedMovies({ fixDelayMs: 150 });
    const header = screen.getByRole("table", { name: "Sample of movie.movies" }).querySelector<HTMLElement>('thead [data-quality-column="genres"]');
    if (!header) throw new Error("No genres header");
    await choose(user, header, "Fix");
    expect(await screen.findByText("Fixing movie.movies.genres… this can take a few minutes.")).toBeTruthy();
  });

  test("a second Fix is disabled while the draft is pending", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    await user.click(screen.getByText("Original"));
    fireEvent.contextMenu(await within(tree).findByText("movies"));
    const fix = await screen.findByRole("menuitem", { name: "Fix" });
    expect(fix.getAttribute("aria-disabled")).toBe("true");
  });

  test("there is no Fix in the virtual view: not on tables, not on columns", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    // A virtual table and an untouched original table in the tree.
    for (const name of ["movies_virtual", "ratings"]) {
      fireEvent.contextMenu(await within(tree).findByText(name));
      expect(screen.queryByRole("menuitem", { name: "Fix" })).toBeNull();
    }
    // A column header of the virtual table's sample.
    const sample = await screen.findByRole("table", { name: "Sample of movie.movies_virtual" });
    const header = sample.querySelector<HTMLElement>('thead [data-quality-column="genres"]');
    if (!header) throw new Error("No genres header");
    fireEvent.contextMenu(header);
    expect(screen.queryByRole("menuitem", { name: "Fix" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Evaluate" })).toBeNull();
  });

  test("quality dots are hidden in the virtual view, and no SQL is shown anywhere", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    const sample = await screen.findByRole("table", { name: "Sample of movie.movies_virtual" });
    expect(sample.querySelector("[data-quality-color]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\bSELECT\b/);

    await user.click(screen.getByText("Original"));
    await waitFor(() => {
      expect(screen.getByRole("table", { name: "Sample of movie.movies" }).querySelector("[data-quality-color]")).toBeTruthy();
    });
  });
});

describe("ExplorerView: approve, rollback, reset, export", () => {
  test("Approve in the tree applies the draft; Rollback then undoes it", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    await user.click(await within(tree).findByRole("button", { name: "Approve movies_virtual" }));
    await waitFor(() => {
      expect(screen.queryByText(/^Draft fix for/)).toBeNull();
    });
    // The latest applied change can be rolled back from the tree.
    await user.click(await within(tree).findByRole("button", { name: "Roll back movies_virtual" }));
    expect(await within(tree).findByText("movies")).toBeTruthy();
    expect(within(tree).queryByText("movies_virtual")).toBeNull();
  });

  test("Approve and Rollback sit on the right edge of the table's row", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    const buttons = (await within(tree).findByRole("button", { name: "Approve movies_virtual" })).closest<HTMLElement>(
      "[data-testid='table-change-actions']",
    );
    expect(within(buttons ?? document.body).getByRole("button", { name: "Roll back movies_virtual" })).toBeTruthy();
    const row = buttons?.parentElement;
    expect(row?.className).toContain("justify-space-between");
    expect(row?.lastElementChild).toBe(buttons ?? null);
    expect(row?.firstElementChild?.textContent).toBe("movies_virtual");
  });

  test("Rollback in the draft banner discards the draft", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    const banner = screen.getByText(/^Draft fix for/).closest<HTMLElement>(".ant-alert");
    if (!banner) throw new Error("No banner");
    await user.click(within(banner).getByRole("button", { name: "Rollback" }));
    expect(await within(tree).findByText("movies")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText(/^Draft fix for/)).toBeNull();
    });
  });

  test("Reset and Export sit on the right edge of the warehouse row", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    const actions = within(tree).getByRole("button", { name: "Reset" }).closest<HTMLElement>("[data-testid='warehouse-actions']");
    const row = actions?.parentElement;
    // The title fills the row, and the actions are pushed to its end.
    expect(row?.className).toContain("justify-space-between");
    expect(row?.lastElementChild).toBe(actions ?? null);
    expect(row?.closest<HTMLElement>(".ant-tree-title")?.style.width).toContain("calc(100%");
  });

  test("Reset asks first, then clears every virtual table", async () => {
    const { user, tree } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    await user.click(within(tree).getByRole("button", { name: "Reset" }));
    expect(await screen.findByText("Reset this warehouse?")).toBeTruthy();
    const confirm = screen.getByText("Reset this warehouse?").closest<HTMLElement>(".ant-popover");
    if (!confirm) throw new Error("No confirmation");
    await user.click(within(confirm).getByRole("button", { name: "Reset" }));
    expect(await within(tree).findByText("movies")).toBeTruthy();
    expect(within(tree).queryByText("movies_virtual")).toBeNull();
  });

  test("Export downloads the approved transforms; with none approved it says so", async () => {
    const { user, tree, files } = await openEvaluatedMovies();
    await fixMovies(user, tree);
    await user.click(within(tree).getByRole("button", { name: /Export/ }));
    await user.click(await screen.findByText("SQL script"));
    expect(await screen.findByText(/Export failed: There are no approved transforms/)).toBeTruthy();

    await user.click(await within(tree).findByRole("button", { name: "Approve movies_virtual" }));
    await waitFor(() => {
      expect(screen.queryByText(/^Draft fix for/)).toBeNull();
    });
    await user.click(within(tree).getByRole("button", { name: /Export/ }));
    await user.click(await screen.findByText("dbt project"));
    await waitFor(() => {
      expect(files.map((file) => file.fileName)).toEqual(["data_wizard_transforms.tar.gz"]);
    });
  });
});
