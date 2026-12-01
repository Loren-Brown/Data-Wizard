/** Tests for the transform state (transform service plan). */
import { describe, expect, test } from "bun:test";
import { act, screen, waitFor } from "@testing-library/react";
import { createMockTransformClient } from "../../services/transform/mock-transform-client.ts";
import { TransformServiceError } from "../../services/transform/errors.ts";
import type { ExportFile } from "../../services/transform/types.ts";
import { DEMO_WAREHOUSE } from "../../services/warehouse/mock-warehouse-client.ts";
import { FIX_NOT_CONFIGURED_MESSAGE, useTransforms, type TransformContextValue } from "../TransformContext.tsx";
import { LOREN, renderWithProviders } from "../../../tests/helpers/helpers.tsx";

const ID = DEMO_WAREHOUSE.warehouseConnectionId;

/**
 * Renders a probe that exposes the transform state.
 * @param options - Render options.
 * @param options.download - Download recorder.
 * @param options.client - Transform client.
 */
function renderProbe(options: { download?: (file: ExportFile) => void; client?: ReturnType<typeof createMockTransformClient> } = {}) {
  const ref: { current: TransformContextValue | null } = { current: null };
  /** Exposes the context. */
  function Probe(): React.JSX.Element {
    ref.current = useTransforms();
    const history = ref.current.changesFor(ID);
    return <span>{history?.draft ? `draft:${history.draft.summary}` : `applied:${String(history?.applied.length ?? "-")}`}</span>;
  }
  const client = options.client ?? createMockTransformClient();
  renderWithProviders(<Probe />, { signedInAs: LOREN, transformClient: client, ...(options.download ? { download: options.download } : {}) });
  return { ref, client };
}

/**
 * The current context value.
 * @param ref - Probe ref.
 * @param ref.current - The value.
 */
const value = (ref: { current: TransformContextValue | null }): TransformContextValue => {
  if (ref.current === null) throw new Error("not rendered");
  return ref.current;
};

describe("TransformContext", () => {
  test("a fix loads the draft and bumps the revision; approve and rollback update the history", async () => {
    const { ref } = renderProbe();
    let made = false;
    await act(async () => {
      made = await value(ref).fix({ warehouseConnectionId: ID, schema: "movie", table: "movies" });
    });
    expect(made).toBe(true);
    expect(value(ref).revision(ID)).toBe(1);
    expect(await screen.findByText(/^draft:/)).toBeTruthy();
    await act(() => value(ref).approve(ID));
    expect(await screen.findByText("applied:1")).toBeTruthy();
    await act(() => value(ref).rollback(ID));
    expect(await screen.findByText("applied:0")).toBeTruthy();
  });

  test("a failed fix shows a toast (no key → how to save one) and returns false", async () => {
    const client = createMockTransformClient();
    client.failNext = new TransformServiceError(409, "agent_not_configured", "no key");
    const { ref } = renderProbe({ client });
    let made = true;
    await act(async () => {
      made = await value(ref).fix({ warehouseConnectionId: ID, schema: "movie", table: "movies" });
    });
    expect(made).toBe(false);
    expect(await screen.findByText(FIX_NOT_CONFIGURED_MESSAGE)).toBeTruthy();
    expect(FIX_NOT_CONFIGURED_MESSAGE).toContain("user settings → Open Router Key");
  });

  test("export hands the file to the download function; nothing to export is a toast", async () => {
    const files: ExportFile[] = [];
    const { ref } = renderProbe({ download: (file) => files.push(file) });
    await act(() => value(ref).exportTransforms(ID, "sql"));
    expect(await screen.findByText(/Export failed/)).toBeTruthy();
    await act(async () => {
      await value(ref).fix({ warehouseConnectionId: ID, schema: "movie", table: "movies" });
      await value(ref).approve(ID);
    });
    await act(() => value(ref).exportTransforms(ID, "dbt"));
    await waitFor(() => {
      expect(files.map((file) => file.fileName)).toEqual(["data_wizard_transforms.tar.gz"]);
    });
  });
});
