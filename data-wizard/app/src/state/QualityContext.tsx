/**
 * Client-side cache of data quality results, shared by the Explorer's tree
 * and sample viewer. Results are keyed by warehouse connection, schema,
 * table, and column. A table's stored results load once (from the data
 * quality service) the first time it's shown, and every Evaluate response is
 * merged in. Pending checks are tracked so spinners show and a check already
 * running isn't started again.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { App } from "antd";
import { useServices } from "../services/ServicesContext.tsx";
import { DataQualityServiceError } from "../services/data-quality/errors.ts";
import type { ColumnQuality, EvaluationResult } from "../services/data-quality/types.ts";

/** A table in a warehouse. */
export interface QualityTarget {
  warehouseId: string;
  schema: string;
  table: string;
}

/** What the cache offers. */
export interface QualityContextValue {
  /** Cached results for a table, by column; `undefined` before anything is known. */
  columnsFor: (target: QualityTarget) => Readonly<Record<string, ColumnQuality>> | undefined;
  /** True while a check covering the table (no column) or that column runs. */
  isPending: (target: QualityTarget, column?: string) => boolean;
  /** Loads a table's stored results once. */
  loadTable: (target: QualityTarget) => void;
  /** Starts a check of every column (ignored while one covering the table runs). */
  evaluateTable: (target: QualityTarget) => void;
  /** Starts a check of one column (ignored while one covering it runs). */
  evaluateColumn: (target: QualityTarget, column: string) => void;
}

/** Pending checks for one table. */
interface PendingChecks {
  table: boolean;
  columns: string[];
}

/** Message shown when the user has no saved key. */
export const NOT_CONFIGURED_MESSAGE =
  "Save an API key and model first: open user settings → Open Router Key, then try Evaluate again.";

const QualityContext = createContext<QualityContextValue | null>(null);

/**
 * Cache key for a table.
 * @param target - The table.
 */
const tableKey = (target: QualityTarget): string => JSON.stringify([target.warehouseId, target.schema, target.table]);

/**
 * Message to show for a failed check.
 * @param error - Anything thrown by the client.
 */
function failureMessage(error: unknown): string {
  if (error instanceof DataQualityServiceError && error.code === "agent_not_configured") return NOT_CONFIGURED_MESSAGE;
  const detail = error instanceof Error && error.message !== "" ? error.message : "Something went wrong.";
  return `Evaluation failed: ${detail}`;
}

/**
 * Provides the quality cache. Must be inside Ant Design's `App` (for toasts)
 * and the services provider.
 * @param props - Children.
 * @param props.children - The app tree.
 */
export function QualityProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { dataQualityClient } = useServices();
  const { message } = App.useApp();
  const [results, setResults] = useState<Record<string, Record<string, ColumnQuality>>>({});
  const [pending, setPending] = useState<Record<string, PendingChecks>>({});
  // Tables whose stored results were requested (never twice).
  const requested = useRef(new Set<string>());
  // The same pending state, readable synchronously (to refuse double starts).
  const pendingRef = useRef<Record<string, PendingChecks>>({});

  /**
   * Merges results into the cache, keeping whichever is newer per column.
   * @param key - Table key.
   * @param columns - Column results.
   */
  const merge = useCallback((key: string, columns: readonly ColumnQuality[]): void => {
    setResults((current) => {
      const table = { ...(current[key] ?? {}) };
      for (const column of columns) {
        const existing = table[column.column];
        if (!existing || existing.evaluatedAt <= column.evaluatedAt) table[column.column] = column;
      }
      return { ...current, [key]: table };
    });
  }, []);

  /**
   * Updates the pending checks of a table.
   * @param key - Table key.
   * @param update - Next pending state from the current one.
   */
  const updatePending = useCallback((key: string, update: (current: PendingChecks) => PendingChecks): void => {
    const next = update(pendingRef.current[key] ?? { table: false, columns: [] });
    pendingRef.current = { ...pendingRef.current, [key]: next };
    setPending(pendingRef.current);
  }, []);

  /**
   * Runs one check and merges its result.
   * @param target - The table.
   * @param column - One column, or undefined for the whole table.
   */
  const run = useCallback(
    (target: QualityTarget, column?: string): void => {
      const key = tableKey(target);
      const current = pendingRef.current[key] ?? { table: false, columns: [] };
      if (current.table || (column !== undefined && current.columns.includes(column))) return;
      updatePending(key, (p) =>
        column === undefined ? { ...p, table: true } : { ...p, columns: [...p.columns, column] },
      );
      const ref = { warehouseConnectionId: target.warehouseId, schema: target.schema, table: target.table };
      const request: Promise<EvaluationResult> =
        column === undefined ? dataQualityClient.evaluateTable(ref) : dataQualityClient.evaluateColumn({ ...ref, column });
      request
        .then(
          (result) => {
            merge(key, result.columns.map((c) => ({ ...c, evaluatedAt: result.evaluatedAt })));
          },
          (error: unknown) => {
            void message.error(failureMessage(error));
          },
        )
        .finally(() => {
          updatePending(key, (p) =>
            column === undefined ? { ...p, table: false } : { ...p, columns: p.columns.filter((c) => c !== column) },
          );
        });
    },
    [dataQualityClient, merge, message, updatePending],
  );

  const value = useMemo<QualityContextValue>(
    () => ({
      columnsFor: (target) => results[tableKey(target)],
      isPending: (target, column) => {
        const checks = pending[tableKey(target)];
        if (!checks) return false;
        return checks.table || (column !== undefined && checks.columns.includes(column));
      },
      loadTable: (target) => {
        const key = tableKey(target);
        if (requested.current.has(key)) return;
        requested.current.add(key);
        dataQualityClient
          .getResults({ warehouseConnectionId: target.warehouseId, schema: target.schema, table: target.table })
          .then(
            (columns) => {
              merge(key, columns);
            },
            () => {
              // No stored results to show (service down): allow a later retry.
              requested.current.delete(key);
            },
          );
      },
      evaluateTable: (target) => {
        run(target);
      },
      evaluateColumn: (target, column) => {
        run(target, column);
      },
    }),
    [results, pending, dataQualityClient, merge, run],
  );

  return <QualityContext.Provider value={value}>{children}</QualityContext.Provider>;
}

/**
 * Returns the quality cache.
 * @throws When used outside {@link QualityProvider}.
 */
export function useQuality(): QualityContextValue {
  const value = useContext(QualityContext);
  if (!value) throw new Error("useQuality must be used inside <QualityProvider>");
  return value;
}
