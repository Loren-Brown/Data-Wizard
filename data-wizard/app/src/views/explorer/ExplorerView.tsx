/**
 * Warehouse Explorer, built on the warehouse service (`WarehouseClient`).
 *
 * Desktop (md and up): an antd DirectoryTree fills the left third and the
 * sample viewer the right two thirds. Both panels fill the page height and
 * scroll on their own.
 *
 * Mobile: one panel at a time. Selecting a table swaps the tree for the
 * sample viewer; swiping right (or the Back button) returns to the tree.
 *
 * Tree levels: warehouse → schema → table/view. The first warehouse opens on
 * load; others load their description the first time they're expanded.
 * Selecting a table loads its sample immediately.
 *
 * Data quality (quality.tsx): right-click a table or a column → Evaluate.
 * Checked columns get a colour dot (hover for details) and a status tag.
 *
 * Transforms (transform.tsx): a master Original / Virtual toggle switches the
 * tree and the sample between the real warehouse and the virtual one (a
 * yellow "Virtual" tag in both headers and a yellow outline on both panels). Right-click → Fix asks the agent for
 * a draft; the Explorer then switches to Virtual. The draft gets Approve and
 * Rollback (banner and tree), the latest applied change gets Rollback, and
 * each warehouse has Export and Reset in Virtual mode. Quality dots are hidden
 * in Virtual mode. No SQL is ever shown.
 */
import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Grid,
  InputNumber,
  Row,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Tree,
  Typography,
  theme,
  type TableColumnsType,
  type TreeDataNode,
} from "antd";
import {
  ArrowLeftOutlined,
  CloudServerOutlined,
  DatabaseOutlined,
  EyeOutlined,
  ReloadOutlined,
  TableOutlined,
} from "@ant-design/icons";
import { useServices } from "../../services/ServicesContext.tsx";
import type {
  DataSample,
  Warehouse,
  WarehouseColumn,
  WarehouseDescription,
  WarehouseTable,
  WarehouseView,
} from "../../services/warehouse/types.ts";
import type { QualityTarget } from "../../state/QualityContext.tsx";
import { useSession } from "../../state/SessionContext.tsx";
import { useTransforms } from "../../state/TransformContext.tsx";
import { ColumnQualityTag, useLoadQuality } from "./quality.tsx";
import {
  DraftBanner,
  FixingPreview,
  OriginalColumnLabel,
  OriginalTableTitle,
  useVirtualPanelStyle,
  ViewToggle,
  VirtualColumnLabel,
  VirtualTableTitle,
  VirtualTag,
  WarehouseTransformActions,
} from "./transform.tsx";

/** Default rows per sample (matches the service default). */
const DEFAULT_SAMPLE_SIZE = 25;
/** Largest sample the service allows. */
const MAX_SAMPLE_SIZE = 1000;
/** Smallest rightward movement, in pixels, that counts as a swipe back. */
const SWIPE_MIN_DISTANCE = 60;

/** A value that is loading, loaded, or failed. */
type Loadable<T> = { state: "loading" } | { state: "ready"; value: T } | { state: "error"; message: string };

/** A selected table. */
interface TableSelection {
  warehouseId: string;
  schema: string;
  table: string;
  /**
   * The original table behind the selection (the table itself, or the one a
   * virtual table replaces), so the selection follows the toggle: `messy` ↔ `messy_virtual`.
   */
  baseTable: string;
}

/**
 * Finds the selected table in a description, following the toggle: the same
 * name, else the virtual table that replaces the base table, else the base table.
 * @param description - The current view's description.
 * @param selection - The selection.
 */
function resolveTable(description: WarehouseDescription, selection: TableSelection): WarehouseTable | undefined {
  const tables = description.schemas.find((schema) => schema.name === selection.schema)?.tables ?? [];
  return (
    tables.find((table) => table.name === selection.table) ??
    tables.find((table) => table.virtualOf === selection.baseTable) ??
    tables.find((table) => table.name === selection.baseTable)
  );
}

/**
 * The original table behind a table of the current view, or `null` for a new virtual table.
 * @param warehouseId - Warehouse id.
 * @param schema - Schema name.
 * @param table - The table.
 */
function baseTargetOf(warehouseId: string, schema: string, table: WarehouseTable): QualityTarget | null {
  if (table.origin === undefined || table.origin === "original") return { warehouseId, schema, table: table.name };
  return table.virtualOf ? { warehouseId, schema, table: table.virtualOf } : null;
}

/**
 * Tree node keys are JSON arrays tagged with the node type, so names
 * containing any character stay unambiguous.
 */
type NodeKey =
  | ["warehouse", string]
  | ["schema", string, string]
  | ["table", string, string, string]
  | ["status", string];

/** Serializes a node key. */
const toKey = (key: NodeKey): string => JSON.stringify(key);

/**
 * Parses a node key from {@link toKey}.
 * @param key - Tree key.
 */
const parseKey = (key: string): NodeKey => JSON.parse(key) as NodeKey;

/**
 * Message to show for a failed call.
 * @param error - Anything thrown by a client.
 */
function errorMessage(error: unknown): string {
  return error instanceof Error && error.message !== "" ? error.message : "Something went wrong. Try again.";
}

/**
 * Renders one sample cell: NULL in grey, objects as JSON, everything else as text.
 * @param value - Cell value from the service.
 */
function formatCell(value: unknown): React.ReactNode {
  if (value === null || value === undefined) {
    return (
      <Typography.Text type="secondary" italic>
        NULL
      </Typography.Text>
    );
  }
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  // JSON values from the service are only objects and arrays beyond this point.
  return JSON.stringify(value);
}

/**
 * Detects a rightward swipe on touch screens (native touch events; antd has
 * no gesture component). Mostly-vertical movement is ignored, so scrolling
 * doesn't trigger it.
 * @param onSwipeRight - Called once per qualifying swipe.
 * @returns Touch handlers to spread onto the swipe area.
 */
function useSwipeRight(onSwipeRight: () => void): {
  onTouchStart: (event: TouchEvent) => void;
  onTouchEnd: (event: TouchEvent) => void;
} {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event) => {
      const touch = event.touches[0];
      start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd: (event) => {
      const touch = event.changedTouches[0];
      const from = start.current;
      start.current = null;
      if (!touch || !from) return;
      const dx = touch.clientX - from.x;
      const dy = Math.abs(touch.clientY - from.y);
      if (dx >= SWIPE_MIN_DISTANCE && dx > dy * 2) onSwipeRight();
    },
  };
}

/**
 * Columns of the column-list table. In the original view: the quality label
 * and tag. In the virtual view: plain names (with Fix), and no quality column.
 * @param base - The original table behind the selection (`null` for a new virtual table).
 * @param view - Current view.
 * @param onFixed - Called after a fix made a draft.
 */
const columnListColumns = (base: QualityTarget | null, view: WarehouseView, onFixed: () => void): TableColumnsType<WarehouseColumn> => [
  {
    title: "Column",
    dataIndex: "name",
    key: "name",
    render: (_, column) =>
      view === "original" && base !== null ? (
        <OriginalColumnLabel target={base} column={column.name} onFixed={onFixed} />
      ) : (
        <VirtualColumnLabel column={column.name} />
      ),
  },
  ...(view === "original" && base !== null
    ? [{ title: "Quality", key: "quality", render: (_: unknown, column: WarehouseColumn) => <ColumnQualityTag target={base} column={column.name} /> }]
    : []),
  { title: "Type", dataIndex: "type", key: "type" },
  { title: "Nullable", key: "nullable", render: (_, column) => (column.nullable ? "Yes" : "No") },
  {
    title: "Key",
    key: "primaryKey",
    render: (_, column) => (column.primaryKey ? <Tag color="gold">Primary key</Tag> : null),
  },
];

/** One sample row for the antd Table, with a stable key. */
interface SampleRow {
  key: number;
  values: Record<string, unknown>;
}

/**
 * The sample viewer for one table: loads a sample as soon as it mounts and
 * again whenever the size changes or Reload is pressed. Columns are on a
 * second tab. Mounted with a key per table, so switching tables resets it.
 * @param props - The selection, its table description, and an optional Back action.
 */
function SampleViewer({
  selection,
  table,
  view,
  onFixed,
  onBack,
}: {
  /** The selection, with `table` set to the table shown. */
  selection: TableSelection;
  table: WarehouseTable;
  view: WarehouseView;
  /** Called after a fix made a draft. */
  onFixed: () => void;
  /** Shown as a Back button (mobile only). */
  onBack?: () => void;
}): React.JSX.Element {
  const { warehouseClient } = useServices();
  const panelStyle = useVirtualPanelStyle(view);
  const base = baseTargetOf(selection.warehouseId, selection.schema, table);
  const [sampleSize, setSampleSize] = useState<number>(DEFAULT_SAMPLE_SIZE);
  const [reloads, setReloads] = useState(0);
  // The latest finished request, tagged with what it was for. While a newer
  // request runs, the previous rows stay visible under a loading overlay.
  const [loaded, setLoaded] = useState<{ key: string; result: Loadable<DataSample> } | null>(null);
  const requestKey = `${String(sampleSize)}:${String(reloads)}`;
  const loading = loaded?.key !== requestKey;
  const label = `${selection.schema}.${selection.table}`;
  // The original table's issues: dots in the original view, and whether Fix is offered.
  useLoadQuality(base ?? selection);

  useEffect(() => {
    let cancelled = false;
    const key = `${String(sampleSize)}:${String(reloads)}`;
    warehouseClient
      .sampleData({
        warehouseConnectionId: selection.warehouseId,
        schema: selection.schema,
        table: selection.table,
        sampleLimit: sampleSize,
        view,
      })
      .then(
        (value) => {
          if (!cancelled) setLoaded({ key, result: { state: "ready", value } });
        },
        (error: unknown) => {
          if (!cancelled) setLoaded({ key, result: { state: "error", message: errorMessage(error) } });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [warehouseClient, selection.warehouseId, selection.schema, selection.table, sampleSize, reloads, view]);

  const sample = loaded?.result.state === "ready" ? loaded.result.value : null;
  const sampleColumns: TableColumnsType<SampleRow> = (sample?.columns ?? table.columns.map((c) => c.name)).map(
    (name) => ({
      title:
        view === "original" && base !== null ? (
          <OriginalColumnLabel target={base} column={name} onFixed={onFixed} />
        ) : (
          <VirtualColumnLabel column={name} />
        ),
      key: name,
      render: (_, row) => formatCell(row.values[name]),
    }),
  );
  const sampleRows: SampleRow[] = sample?.rows.map((values, index) => ({ key: index, values })) ?? [];

  return (
    <Card
      size="small"
      style={{ height: "100%", display: "flex", flexDirection: "column", ...panelStyle }}
      // The body doesn't scroll itself: the tab bar stays pinned and only the
      // active tab's content scrolls (see the Tabs styles below).
      styles={{ body: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" } }}
      title={
        <Space wrap>
          {onBack && <Button icon={<ArrowLeftOutlined />} onClick={onBack} aria-label="Back to tree" />}
          {table.kind === "view" ? <EyeOutlined /> : <TableOutlined />}
          {label}
          {table.kind === "view" && <Tag>view</Tag>}
          <VirtualTag view={view} />
        </Space>
      }
      extra={
        <Space wrap>
          <InputNumber
            aria-label="Sample size"
            min={1}
            max={MAX_SAMPLE_SIZE}
            precision={0}
            value={sampleSize}
            onChange={(value) => {
              setSampleSize(value ?? DEFAULT_SAMPLE_SIZE);
            }}
            suffix="rows"
          />
          <Button
            icon={<ReloadOutlined />}
            aria-label="Reload"
            onClick={() => {
              setReloads((count) => count + 1);
            }}
          />
        </Space>
      }
    >
      <Tabs
        // Fill the card body. antd sizes the tab content's wrapper
        // (.ant-tabs-body-holder: flex auto, min-height 0) but has no style hook
        // for it, so the inner .ant-tabs-body (`styles.body`) fills it with
        // height 100% and scrolls; the tab bar stays pinned above it.
        style={{ flex: 1, minHeight: 0 }}
        styles={{ body: { height: "100%", overflow: "auto" } }}
        items={[
          {
            key: "sample",
            label: "Sample",
            children: (
              <Flex vertical gap="small">
                {!loading && loaded.result.state === "error" && (
                  <Alert type="error" showIcon title={loaded.result.message} />
                )}
                <Table<SampleRow>
                  aria-label={`Sample of ${label}`}
                  size="small"
                  loading={loading}
                  columns={sampleColumns}
                  dataSource={sampleRows}
                  scroll={{ x: "max-content" }}
                  pagination={{ pageSize: 25, hideOnSinglePage: true }}
                />
              </Flex>
            ),
          },
          {
            key: "columns",
            label: "Columns",
            children: (
              <Table<WarehouseColumn>
                aria-label={`Columns of ${label}`}
                size="small"
                rowKey="name"
                columns={columnListColumns(base, view, onFixed)}
                dataSource={table.columns}
                pagination={false}
              />
            ),
          },
        ]}
      />
    </Card>
  );
}

/** Renders the Warehouse Explorer. */
export function ExplorerView(): React.JSX.Element {
  const { warehouseClient } = useServices();
  const transforms = useTransforms();
  const { user } = useSession();
  const userId = user?.userId;
  const isMobile = Grid.useBreakpoint().md === false;
  const [warehouses, setWarehouses] = useState<Loadable<Warehouse[]>>({ state: "loading" });
  // The master toggle's choice (kept for this visit only). The view shown
  // falls back to Original while no warehouse has a virtual table (below).
  const [chosenView, setView] = useState<WarehouseView>("original");
  const virtualAvailable =
    warehouses.state === "ready" &&
    warehouses.value.some(({ warehouseConnectionId }) => {
      const history = transforms.changesFor(warehouseConnectionId);
      return history !== undefined && (history.draft !== null || history.applied.length > 0);
    });
  const view: WarehouseView = virtualAvailable ? chosenView : "original";
  const panelStyle = useVirtualPanelStyle(view);
  const { token } = theme.useToken();
  /** Switches to the virtual view (after a fix made a draft). */
  const showVirtual = useCallback((): void => {
    setView("virtual");
  }, []);
  /**
   * The description cache key of a warehouse in the current view. A virtual
   * description is per transform revision, so it reloads after every change.
   * @param id - Warehouse id.
   */
  const { revisions, loadChanges } = transforms;
  const descriptionKey = useCallback(
    (id: string): string => (view === "virtual" ? `virtual:${id}:${String(revisions[id] ?? 0)}` : `original:${id}`),
    [view, revisions],
  );

  // Description per view and warehouse (see descriptionKey); missing means "not requested yet".
  const [descriptions, setDescriptions] = useState<Record<string, Loadable<WarehouseDescription>>>({});
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [selection, setSelection] = useState<TableSelection | null>(null);
  // Mobile only: whether the sample viewer replaces the tree.
  const [showSampleOnMobile, setShowSampleOnMobile] = useState(false);
  // Latest request number per warehouse, so a superseded reply (e.g. from
  // before a Retry) is ignored.
  const requestIds = useRef(new Map<string, number>());

  /**
   * Requests a warehouse's description and stores the result under its id.
   * On success its schemas are expanded.
   * @param id - Warehouse connection id.
   */
  const loadDescription = useCallback(
    (id: string): void => {
      const key = descriptionKey(id);
      const requestId = (requestIds.current.get(key) ?? 0) + 1;
      requestIds.current.set(key, requestId);
      setDescriptions((current) => ({ ...current, [key]: { state: "loading" } }));
      // The change history drives the draft banner and the tree's buttons.
      loadChanges(id);
      warehouseClient.describeWarehouse(id, view).then(
        (value) => {
          if (requestIds.current.get(key) !== requestId) return;
          setDescriptions((current) => ({ ...current, [key]: { state: "ready", value } }));
          const schemaKeys = value.schemas.map((schema) => toKey(["schema", id, schema.name]));
          setExpandedKeys((current) => [...new Set([...current, ...schemaKeys])]);
        },
        (error: unknown) => {
          if (requestIds.current.get(key) !== requestId) return;
          setDescriptions((current) => ({ ...current, [key]: { state: "error", message: errorMessage(error) } }));
        },
      );
    },
    [warehouseClient, descriptionKey, view, loadChanges],
  );

  // Load the user's warehouses, then open the first one (its description is
  // loaded by the effect below, like any open warehouse's).
  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;
    warehouseClient.listWarehouses(userId).then(
      (list) => {
        if (cancelled) return;
        setWarehouses({ state: "ready", value: list });
        const first = list[0];
        if (first) setExpandedKeys([toKey(["warehouse", first.warehouseConnectionId])]);
      },
      (error: unknown) => {
        if (!cancelled) setWarehouses({ state: "error", message: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [warehouseClient, userId]);

  // After the view or a warehouse's transforms change, load the open
  // warehouses' descriptions again. Deferred to a timer, so the effect itself
  // never sets state.
  useEffect(() => {
    if (warehouses.state !== "ready") return;
    const missing = warehouses.value
      .map((warehouse) => warehouse.warehouseConnectionId)
      .filter((id) => expandedKeys.includes(toKey(["warehouse", id])) && descriptions[descriptionKey(id)] === undefined);
    if (missing.length === 0) return;
    const timer = setTimeout(() => {
      for (const id of missing) loadDescription(id);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [warehouses, expandedKeys, descriptions, descriptionKey, loadDescription]);

  const swipe = useSwipeRight(() => {
    setShowSampleOnMobile(false);
  });

  /**
   * A single non-selectable status line under a warehouse (loading, error, empty).
   * @param id - Warehouse id.
   * @param title - What to show.
   */
  const statusNode = (id: string, title: React.ReactNode): TreeDataNode => ({
    key: toKey(["status", id]),
    title,
    selectable: false,
    isLeaf: true,
    icon: null,
  });

  /**
   * Children of a warehouse node, from its description state.
   * @param id - Warehouse id.
   */
  const warehouseChildren = (id: string): TreeDataNode[] => {
    const description = descriptions[descriptionKey(id)];
    if (description === undefined || description.state === "loading") {
      return [
        statusNode(
          id,
          <Space>
            <Spin size="small" />
            Loading…
          </Space>,
        ),
      ];
    }
    if (description.state === "error") {
      return [
        statusNode(
          id,
          <Space wrap>
            <Typography.Text type="danger">{description.message}</Typography.Text>
            <Button
              size="small"
              type="link"
              onClick={(event) => {
                event.stopPropagation();
                loadDescription(id);
              }}
            >
              Retry
            </Button>
          </Space>,
        ),
      ];
    }
    if (description.value.schemas.length === 0) return [statusNode(id, "No readable tables")];
    return description.value.schemas.map((schema) => ({
      key: toKey(["schema", id, schema.name]),
      title: schema.name,
      icon: <DatabaseOutlined />,
      selectable: false,
      children: schema.tables.map((table) => ({
        key: toKey(["table", id, schema.name, table.name]),
        title:
          view === "original" ? (
            <OriginalTableTitle target={{ warehouseId: id, schema: schema.name, table: table.name }} name={table.name} onFixed={showVirtual} />
          ) : (
            <VirtualTableTitle
              warehouseId={id}
              schema={schema.name}
              name={table.name}
              virtualOf={table.virtualOf ?? null}
              isOriginal={table.origin === "original"}
            />
          ),
        icon: table.kind === "view" ? <EyeOutlined /> : <TableOutlined />,
        isLeaf: true,
      })),
    }));
  };

  const treeData: TreeDataNode[] =
    warehouses.state === "ready"
      ? warehouses.value.map((warehouse) => ({
          key: toKey(["warehouse", warehouse.warehouseConnectionId]),
          title: (
            // Name on the left; in the virtual view, Export and Reset on the right edge of the row.
            <Flex justify="space-between" align="center" gap="small" wrap>
              <Space size={4}>
                {warehouse.name}
                <Tag>{warehouse.environment}</Tag>
              </Space>
              {view === "virtual" && <WarehouseTransformActions warehouseId={warehouse.warehouseConnectionId} />}
            </Flex>
          ),
          icon: <CloudServerOutlined />,
          selectable: false,
          children: warehouseChildren(warehouse.warehouseConnectionId),
        }))
      : [];

  const selectedDescription = selection ? descriptions[descriptionKey(selection.warehouseId)] : undefined;
  const selectedTable =
    selection && selectedDescription?.state === "ready" ? resolveTable(selectedDescription.value, selection) : undefined;
  // The selection as shown in this view (e.g. messy → messy_virtual).
  const shownSelection = selection && selectedTable ? { ...selection, table: selectedTable.name } : null;

  const treePanel = (
    <Card
      size="small"
      title={
        <Space size={4}>
          Warehouses
          <VirtualTag view={view} />
        </Space>
      }
      extra={<ViewToggle view={view} onChange={setView} virtualAvailable={virtualAvailable} />}
      style={{ height: "100%", display: "flex", flexDirection: "column", ...panelStyle }}
      styles={{ body: { flex: 1, minHeight: 0, overflow: "auto" } }}
    >
      <Tree.DirectoryTree
        expandAction="click"
        blockNode
        // Titles fill the row (less the node icon), so a title can push
        // content to the right edge (the warehouse's Export and Reset).
        styles={{ itemTitle: { display: "inline-block", width: `calc(100% - ${String(token.controlHeightSM)}px)` } }}
        treeData={treeData}
        expandedKeys={expandedKeys}
        selectedKeys={
          shownSelection ? [toKey(["table", shownSelection.warehouseId, shownSelection.schema, shownSelection.table])] : []
        }
        onExpand={(keys, info) => {
          setExpandedKeys(keys.map(String));
          const key = parseKey(String(info.node.key));
          // Load a warehouse's description the first time it's opened.
          if (info.expanded && key[0] === "warehouse" && descriptions[descriptionKey(key[1])] === undefined) {
            loadDescription(key[1]);
          }
        }}
        onSelect={(keys) => {
          const raw = keys[0];
          if (raw === undefined) return;
          const key = parseKey(String(raw));
          if (key[0] !== "table") return;
          const description = descriptions[descriptionKey(key[1])];
          const table =
            description?.state === "ready"
              ? description.value.schemas.find((schema) => schema.name === key[2])?.tables.find((t) => t.name === key[3])
              : undefined;
          setSelection({ warehouseId: key[1], schema: key[2], table: key[3], baseTable: table?.virtualOf ?? key[3] });
          setShowSampleOnMobile(true);
        }}
      />
    </Card>
  );

  // The warehouse whose fix covers the preview: the selection's, else the first one.
  const previewWarehouseId =
    shownSelection?.warehouseId ?? (warehouses.state === "ready" ? (warehouses.value[0]?.warehouseConnectionId ?? null) : null);
  const samplePanelContent =
    shownSelection && selectedTable ? (
      <SampleViewer
        key={`${view}:${String(transforms.revision(shownSelection.warehouseId))}:${toKey(["table", shownSelection.warehouseId, shownSelection.schema, shownSelection.table])}`}
        selection={shownSelection}
        table={selectedTable}
        view={view}
        onFixed={showVirtual}
        {...(isMobile
          ? {
              onBack: () => {
                setShowSampleOnMobile(false);
              },
            }
          : {})}
      />
    ) : (
      <Card size="small" style={{ height: "100%", ...panelStyle }}>
        <Empty description="Select a table to see a data sample." />
      </Card>
    );
  const samplePanel = <FixingPreview warehouseId={previewWarehouseId}>{samplePanelContent}</FixingPreview>;

  // Mobile shows one panel: the sample viewer once a table is picked, else the tree.
  const mobilePanel =
    showSampleOnMobile && shownSelection && selectedTable ? (
      <div data-testid="explorer-sample-pane" {...swipe} style={{ height: "100%" }}>
        {samplePanel}
      </div>
    ) : (
      treePanel
    );

  return (
    <Flex vertical gap="middle" style={{ flex: 1, minHeight: 0 }}>
      {warehouses.state === "loading" && <Spin />}
      {warehouses.state === "error" && <Alert type="error" showIcon title={warehouses.message} />}
      {warehouses.state === "ready" && warehouses.value.length === 0 && (
        <Empty description="No warehouses: add one in Connections" />
      )}
      {warehouses.state === "ready" && warehouses.value.length > 0 && (
        <Flex vertical gap="small">
          {warehouses.value.map((warehouse) => (
            <DraftBanner key={warehouse.warehouseConnectionId} warehouseId={warehouse.warehouseConnectionId} warehouseName={warehouse.name} />
          ))}
        </Flex>
      )}
      {warehouses.state === "ready" && warehouses.value.length > 0 && (
        <div style={{ flex: 1, minHeight: 0 }}>
          {isMobile ? (
            mobilePanel
          ) : (
            <Row gutter={16} style={{ height: "100%" }}>
              <Col span={8} style={{ height: "100%" }}>
                {treePanel}
              </Col>
              <Col span={16} style={{ height: "100%" }}>
                {samplePanel}
              </Col>
            </Row>
          )}
        </div>
      )}
    </Flex>
  );
}
