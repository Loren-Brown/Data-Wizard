/**
 * Transform pieces for the Warehouse Explorer:
 * - the master Original / Virtual toggle (right of the tree header; greyed
 *   out until a virtual table exists), and in the virtual view a yellow
 *   "Virtual" tag in the tree and table headers and a yellow panel outline;
 * - the Fix action of the right-click menus, in the original view only
 *   (enabled when the table or column has active issues, or when they aren't
 *   loaded yet, and no fix or draft is pending);
 * - virtual table titles with Approve / Rollback buttons for the draft, and
 *   Rollback for the most recently applied change;
 * - the draft banner (the summary, never SQL) and each warehouse's Reset and
 *   Export actions;
 * - a spinner over the whole data preview while a fix runs.
 * They read and update the shared transform state (TransformContext).
 */
import type { ReactNode } from "react";
import { Alert, Button, Dropdown, Flex, Popconfirm, Segmented, Space, Spin, Tag, theme, Tooltip } from "antd";
import { DownloadOutlined, UndoOutlined } from "@ant-design/icons";
import type { WarehouseView } from "../../services/warehouse/types.ts";
import type { ChangeHistory } from "../../services/transform/types.ts";
import { useQuality, type QualityTarget } from "../../state/QualityContext.tsx";
import { useTransforms } from "../../state/TransformContext.tsx";
import { ColumnQualityLabel, TableQualityTitle, type FixAction } from "./quality.tsx";

/**
 * The master toggle between the original and the virtual warehouse. Always
 * shown; greyed out (Virtual disabled) while no virtual table exists.
 * @param props - Current view, setter, and availability.
 * @param props.view - Current view.
 * @param props.onChange - Called with the chosen view.
 * @param props.virtualAvailable - True when some warehouse has a draft or an applied fix.
 */
export function ViewToggle({
  view,
  onChange,
  virtualAvailable,
}: {
  view: WarehouseView;
  onChange: (view: WarehouseView) => void;
  virtualAvailable: boolean;
}): React.JSX.Element {
  const toggle = (
    <Segmented<WarehouseView>
      size="small"
      aria-label="Warehouse view"
      value={view}
      disabled={!virtualAvailable}
      options={[
        { label: "Original", value: "original" },
        { label: "Virtual", value: "virtual" },
      ]}
      onChange={onChange}
    />
  );
  return virtualAvailable ? toggle : <Tooltip title="No virtual tables yet: right-click a table → Fix">{toggle}</Tooltip>;
}

/**
 * The yellow "Virtual" tag shown in the tree and table headers in the virtual view.
 * @param props - Current view.
 * @param props.view - Current view.
 */
export function VirtualTag({ view }: { view: WarehouseView }): React.JSX.Element | null {
  return view === "virtual" ? (
    <Tag color="gold" data-testid="virtual-tag">
      Virtual
    </Tag>
  ) : null;
}

/**
 * Panel style that marks the virtual warehouse: a yellow outline (the theme's
 * warning colour, so dark mode works). An outline doesn't change the layout.
 * @param view - Current view.
 */
export function useVirtualPanelStyle(view: WarehouseView): React.CSSProperties {
  const { token } = theme.useToken();
  return view === "virtual" ? { outline: `2px solid ${token.colorWarning}`, outlineOffset: -1 } : {};
}

/**
 * The Fix action for a table or one column of the **original** table.
 * Disabled while a fix runs, while a draft is pending, or when the issues are
 * loaded and there are none.
 * @param target - The original table.
 * @param column - One column, or undefined for the table.
 * @param onFixed - Called after a fix made a draft.
 */
export function useFixAction(target: QualityTarget, column: string | undefined, onFixed: () => void): FixAction {
  const transforms = useTransforms();
  const columns = useQuality().columnsFor(target);
  const hasIssues =
    columns === undefined
      ? true
      : Object.values(columns).some(
          (result) => (column === undefined || result.column === column) && result.issues.some((issue) => issue.status === "active"),
        );
  const busy = transforms.fixing(target.warehouseId) !== null || transforms.changesFor(target.warehouseId)?.draft != null;
  return {
    disabled: busy || !hasIssues,
    onFix: () => {
      void transforms
        .fix({
          warehouseConnectionId: target.warehouseId,
          schema: target.schema,
          table: target.table,
          ...(column === undefined ? {} : { column }),
        })
        .then((made) => {
          if (made) onFixed();
        });
    },
  };
}

/**
 * A spinner shown while a fix of this table runs.
 * @param props - The original table.
 * @param props.target - The table.
 */
export function FixSpinner({ target }: { target: QualityTarget }): React.JSX.Element | null {
  const running = useTransforms().fixing(target.warehouseId);
  if (running?.schema !== target.schema || running.table !== target.table) return null;
  return <Spin size="small" aria-label={`Fixing ${target.table}`} />;
}

/**
 * Which buttons a virtual table gets: Approve and Rollback when it is in the
 * draft, Rollback when it is in the most recently applied change set.
 * @param history - The warehouse's change history.
 * @param schema - Schema name.
 * @param name - Served table name.
 */
function buttonsFor(history: ChangeHistory | undefined, schema: string, name: string): "draft" | "latest" | null {
  /**
   * True when a change set holds the table.
   * @param changeSet - Change set or null.
   * @param changeSet.tables - Its tables.
   */
  const holds = (changeSet: { tables: { schema: string; name: string }[] } | null | undefined): boolean =>
    changeSet?.tables.some((table) => table.schema === schema && table.name === name) ?? false;
  if (holds(history?.draft)) return "draft";
  if (history?.draft == null && holds(history?.applied[0])) return "latest";
  return null;
}

/**
 * A table's tree title in the virtual view: the name and a spinner while a
 * fix of its original runs on the left; on the right edge of the row,
 * Approve / Rollback for the draft, and Rollback for the latest change. No right-click menu: Fix is offered in the original view only.
 * @param props - Warehouse, schema, table, and what it replaces.
 * @param props.warehouseId - Warehouse connection id.
 * @param props.schema - Schema name.
 * @param props.name - Served table name.
 * @param props.virtualOf - The original table it replaces (`null` for new and untouched tables).
 * @param props.isOriginal - True for an untouched original table.
 */
export function VirtualTableTitle({
  warehouseId,
  schema,
  name,
  virtualOf,
  isOriginal,
}: {
  warehouseId: string;
  schema: string;
  name: string;
  virtualOf: string | null;
  isOriginal: boolean;
}): React.JSX.Element {
  const transforms = useTransforms();
  const base = virtualOf ?? (isOriginal ? name : null);
  const target: QualityTarget = { warehouseId, schema, table: base ?? name };
  const buttons = buttonsFor(transforms.changesFor(warehouseId), schema, name);
  /**
   * Stops a button click from selecting the tree node.
   * @param action - The action.
   */
  const click = (action: () => Promise<void>) => (event: React.MouseEvent) => {
    event.stopPropagation();
    void action();
  };
  // Name on the left; Approve / Rollback on the right edge of the row.
  return (
    <Flex justify="space-between" align="center" gap="small" wrap>
      <Space size={4}>
        {name}
        {base !== null && <FixSpinner target={target} />}
      </Space>
      {buttons !== null && (
        <Space size={4} data-testid="table-change-actions">
          {buttons === "draft" && (
            <>
              <Button size="small" type="primary" aria-label={`Approve ${name}`} onClick={click(() => transforms.approve(warehouseId))}>
                Approve
              </Button>
              <Button size="small" aria-label={`Roll back ${name}`} onClick={click(() => transforms.rollback(warehouseId))}>
                Rollback
              </Button>
            </>
          )}
          {buttons === "latest" && (
            <Button
              size="small"
              icon={<UndoOutlined />}
              aria-label={`Roll back ${name}`}
              onClick={click(() => transforms.rollback(warehouseId))}
            >
              Rollback
            </Button>
          )}
        </Space>
      )}
    </Flex>
  );
}

/**
 * A column label in the virtual view: just the name (no right-click menu:
 * Evaluate and Fix are offered in the original view only).
 * @param props - The column.
 * @param props.column - Column name.
 */
export function VirtualColumnLabel({ column }: { column: string }): React.JSX.Element {
  return <span data-quality-column={column}>{column}</span>;
}

/**
 * The banner for a warehouse's pending draft: its summary with Approve and Rollback.
 * @param props - Warehouse id and name.
 * @param props.warehouseId - Warehouse connection id.
 * @param props.warehouseName - Shown in the banner.
 */
export function DraftBanner({ warehouseId, warehouseName }: { warehouseId: string; warehouseName: string }): React.JSX.Element | null {
  const transforms = useTransforms();
  const draft = transforms.changesFor(warehouseId)?.draft;
  if (!draft) return null;
  return (
    <Alert
      type="info"
      showIcon
      title={`Draft fix for ${warehouseName}: ${draft.target.schema}.${draft.target.table}`}
      description={draft.summary}
      action={
        <Space>
          <Button size="small" type="primary" onClick={() => void transforms.approve(warehouseId)}>
            Approve
          </Button>
          <Button size="small" onClick={() => void transforms.rollback(warehouseId)}>
            Rollback
          </Button>
        </Space>
      }
    />
  );
}

/**
 * A warehouse's Export menu (SQL or dbt) and Reset button (with a confirmation).
 * @param props - Warehouse id.
 * @param props.warehouseId - Warehouse connection id.
 */
export function WarehouseTransformActions({ warehouseId }: { warehouseId: string }): React.JSX.Element {
  const transforms = useTransforms();
  return (
    <Space
      size={4}
      data-testid="warehouse-actions"
      onClick={(event) => {
        // Keep clicks from expanding or collapsing the tree node.
        event.stopPropagation();
      }}
    >
      <Dropdown
        trigger={["click"]}
        menu={{
          items: [
            { key: "sql", label: "SQL script" },
            { key: "dbt", label: "dbt project" },
          ],
          onClick: ({ key }) => {
            void transforms.exportTransforms(warehouseId, key === "dbt" ? "dbt" : "sql");
          },
        }}
      >
        <Button size="small" icon={<DownloadOutlined />}>
          Export
        </Button>
      </Dropdown>
      <Popconfirm
        title="Reset this warehouse?"
        description="This clears every virtual table, including a draft."
        okText="Reset"
        okButtonProps={{ danger: true }}
        onConfirm={() => void transforms.reset(warehouseId)}
      >
        <Button size="small" danger>
          Reset
        </Button>
      </Popconfirm>
    </Space>
  );
}

/**
 * An original table's tree title: the quality title (Evaluate), plus Fix and a fix spinner.
 * @param props - Table, name, and callback.
 * @param props.target - The table.
 * @param props.name - Text to show.
 * @param props.onFixed - Called after a fix made a draft.
 */
export function OriginalTableTitle({ target, name, onFixed }: { target: QualityTarget; name: string; onFixed: () => void }): React.JSX.Element {
  const fix = useFixAction(target, undefined, onFixed);
  return <TableQualityTitle target={target} name={name} fix={fix} extra={<FixSpinner target={target} />} />;
}

/**
 * An original column label: the quality label (Evaluate, dot, details), plus Fix.
 * @param props - Table, column, and callback.
 * @param props.target - The table.
 * @param props.column - Column name.
 * @param props.onFixed - Called after a fix made a draft.
 */
export function OriginalColumnLabel({ target, column, onFixed }: { target: QualityTarget; column: string; onFixed: () => void }): React.JSX.Element {
  const fix = useFixAction(target, column, onFixed);
  return <ColumnQualityLabel target={target} column={column} fix={fix} />;
}

/**
 * Covers the data preview with a spinner while a fix runs for the warehouse,
 * naming what is being fixed (fixes can take a few minutes).
 * @param props - Warehouse and the preview.
 * @param props.warehouseId - The warehouse shown, or `null` before any is open.
 * @param props.children - The data preview.
 */
export function FixingPreview({ warehouseId, children }: { warehouseId: string | null; children: ReactNode }): React.JSX.Element {
  const running = useTransforms().fixing(warehouseId ?? "");
  const what = running ? `${running.schema}.${running.table}${running.column === undefined ? "" : `.${running.column}`}` : "";
  return (
    <div data-testid="sample-preview" style={{ height: "100%" }}>
      <Spin
        size="large"
        spinning={running !== null}
        {...(running ? { description: `Fixing ${what}… this can take a few minutes.` } : {})}
        // Fill the panel, so the spinner covers the whole preview.
        styles={{ root: { height: "100%" }, container: { height: "100%" } }}
      >
        {children}
      </Spin>
    </div>
  );
}
