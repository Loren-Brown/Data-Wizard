/**
 * Transform state for the Warehouse Explorer: each warehouse's change history
 * (the draft and the applied change sets), the fix running for it, and the
 * actions (fix, approve, rollback, reset, export). Every change bumps the
 * warehouse's revision, so the Explorer reloads its virtual view. Failures
 * become toasts. No SQL is ever handled here.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { App } from "antd";
import { useServices } from "../services/ServicesContext.tsx";
import { TransformServiceError } from "../services/transform/errors.ts";
import type { ChangeHistory, ExportFile, ExportFormat, FixTarget } from "../services/transform/types.ts";

/** What the transform state offers. */
export interface TransformContextValue {
  /** A warehouse's change history; `undefined` until loaded. */
  changesFor: (warehouseId: string) => ChangeHistory | undefined;
  /** (Re)loads a warehouse's change history. */
  loadChanges: (warehouseId: string) => void;
  /** The fix running for a warehouse, or `null`. */
  fixing: (warehouseId: string) => FixTarget | null;
  /** Starts a fix (ignored while one runs). Resolves `true` when a draft was made. */
  fix: (target: FixTarget) => Promise<boolean>;
  /** Applies the warehouse's draft. */
  approve: (warehouseId: string) => Promise<void>;
  /** Discards the draft, or else undoes the latest applied change. */
  rollback: (warehouseId: string) => Promise<void>;
  /** Clears every transform of the warehouse. */
  reset: (warehouseId: string) => Promise<void>;
  /** Downloads the approved transforms. */
  exportTransforms: (warehouseId: string, format: ExportFormat) => Promise<void>;
  /** Goes up after every change to the warehouse's transforms. */
  revision: (warehouseId: string) => number;
  /** Every warehouse's revision; a new object only when one goes up (safe as a hook dependency). */
  revisions: Readonly<Record<string, number>>;
}

/** Message shown when the user has no saved key. */
export const FIX_NOT_CONFIGURED_MESSAGE = "Save an API key and model first: open user settings → Open Router Key, then try Fix again.";

/** Message shown when there are no issues to fix. */
export const NO_ISSUES_MESSAGE = "There are no data quality issues to fix here. Right-click → Evaluate first.";

const TransformContext = createContext<TransformContextValue | null>(null);

/**
 * Message to show for a failed action.
 * @param action - What failed, e.g. "Fix".
 * @param error - Anything thrown by the client.
 */
function failureMessage(action: string, error: unknown): string {
  if (error instanceof TransformServiceError && error.code === "agent_not_configured") return FIX_NOT_CONFIGURED_MESSAGE;
  if (error instanceof TransformServiceError && error.code === "no_issues") return NO_ISSUES_MESSAGE;
  const detail = error instanceof Error && error.message !== "" ? error.message : "Something went wrong.";
  return `${action} failed: ${detail}`;
}

/**
 * Saves a file in the browser.
 * @param file - The exported file.
 */
function browserDownload(file: ExportFile): void {
  const url = URL.createObjectURL(file.content);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Provides the transform state. Must be inside Ant Design's `App` (for toasts)
 * and the services provider.
 * @param props - Children and an optional download function.
 * @param props.children - The app tree.
 * @param props.download - Receives exported files (default: a browser download).
 */
export function TransformProvider({
  children,
  download = browserDownload,
}: {
  children: ReactNode;
  download?: (file: ExportFile) => void;
}): React.JSX.Element {
  const { transformClient } = useServices();
  const { message } = App.useApp();
  const [histories, setHistories] = useState<Record<string, ChangeHistory>>({});
  const [running, setRunning] = useState<Record<string, FixTarget>>({});
  const [revisions, setRevisions] = useState<Record<string, number>>({});
  // The same running state, readable synchronously (to refuse double starts).
  const runningRef = useRef<Record<string, FixTarget>>({});

  const loadChanges = useCallback(
    (warehouseId: string): void => {
      transformClient.getChanges(warehouseId).then(
        (history) => {
          setHistories((current) => ({ ...current, [warehouseId]: history }));
        },
        () => {
          // Service down: keep what we have; the Status page shows the outage.
        },
      );
    },
    [transformClient],
  );

  /**
   * Records a change: bumps the revision and reloads the history.
   * @param warehouseId - The warehouse.
   */
  const changed = useCallback(
    (warehouseId: string): void => {
      setRevisions((current) => ({ ...current, [warehouseId]: (current[warehouseId] ?? 0) + 1 }));
      loadChanges(warehouseId);
    },
    [loadChanges],
  );

  /**
   * Runs an action, then records the change; failures become a toast.
   * @param action - Name for the failure message.
   * @param warehouseId - The warehouse.
   * @param work - The call.
   */
  const act = useCallback(
    async (action: string, warehouseId: string, work: () => Promise<unknown>): Promise<void> => {
      try {
        await work();
        changed(warehouseId);
      } catch (error) {
        void message.error(failureMessage(action, error));
      }
    },
    [changed, message],
  );

  const fix = useCallback(
    async (target: FixTarget): Promise<boolean> => {
      const id = target.warehouseConnectionId;
      if (runningRef.current[id] !== undefined) return false;
      runningRef.current = { ...runningRef.current, [id]: target };
      setRunning(runningRef.current);
      try {
        await transformClient.fix(target);
        // Load the new history before resolving, so the caller can switch to
        // the virtual view knowing the draft is there.
        const history = await transformClient.getChanges(id);
        setHistories((current) => ({ ...current, [id]: history }));
        changed(id);
        return true;
      } catch (error) {
        void message.error(failureMessage("Fix", error));
        return false;
      } finally {
        const next = { ...runningRef.current };
        Reflect.deleteProperty(next, id);
        runningRef.current = next;
        setRunning(next);
      }
    },
    [transformClient, changed, message],
  );

  const value = useMemo<TransformContextValue>(
    () => ({
      changesFor: (warehouseId) => histories[warehouseId],
      loadChanges,
      fixing: (warehouseId) => running[warehouseId] ?? null,
      fix,
      approve: (warehouseId) => act("Approve", warehouseId, () => transformClient.approve(warehouseId)),
      rollback: (warehouseId) => act("Rollback", warehouseId, () => transformClient.rollback(warehouseId)),
      reset: (warehouseId) => act("Reset", warehouseId, () => transformClient.reset(warehouseId)),
      exportTransforms: async (warehouseId, format) => {
        try {
          download(await transformClient.exportTransforms(warehouseId, format));
        } catch (error) {
          void message.error(failureMessage("Export", error));
        }
      },
      revision: (warehouseId) => revisions[warehouseId] ?? 0,
      revisions,
    }),
    [histories, running, revisions, loadChanges, fix, act, transformClient, download, message],
  );

  return <TransformContext.Provider value={value}>{children}</TransformContext.Provider>;
}

/**
 * Returns the transform state.
 * @throws When used outside {@link TransformProvider}.
 */
export function useTransforms(): TransformContextValue {
  const value = useContext(TransformContext);
  if (!value) throw new Error("useTransforms must be used inside <TransformProvider>");
  return value;
}
