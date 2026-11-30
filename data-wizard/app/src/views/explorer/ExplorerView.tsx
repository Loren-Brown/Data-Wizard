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
} from "../../services/warehouse/types.ts";
import { useSession } from "../../state/SessionContext.tsx";
import { ColumnQualityLabel, ColumnQualityTag, TableQualityTitle, useLoadQuality } from "./quality.tsx";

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
 * Columns of the column-list table, with the quality label and tag.
 * @param selection - The table (for the quality cache).
 */
const columnListColumns = (selection: TableSelection): TableColumnsType<WarehouseColumn> => [
  {
    title: "Column",
    dataIndex: "name",
    key: "name",
    render: (_, column) => <ColumnQualityLabel target={selection} column={column.name} />,
  },
  { title: "Quality", key: "quality", render: (_, column) => <ColumnQualityTag target={selection} column={column.name} /> },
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
  onBack,
}: {
  selection: TableSelection;
  table: WarehouseTable;
  /** Shown as a Back button (mobile only). */
  onBack?: () => void;
}): React.JSX.Element {
  const { warehouseClient } = useServices();
  const [sampleSize, setSampleSize] = useState<number>(DEFAULT_SAMPLE_SIZE);
  const [reloads, setReloads] = useState(0);
  // The latest finished request, tagged with what it was for. While a newer
  // request runs, the previous rows stay visible under a loading overlay.
  const [loaded, setLoaded] = useState<{ key: string; result: Loadable<DataSample> } | null>(null);
  const requestKey = `${String(sampleSize)}:${String(reloads)}`;
  const loading = loaded?.key !== requestKey;
  const label = `${selection.schema}.${selection.table}`;
  useLoadQuality(selection);

  useEffect(() => {
    let cancelled = false;
    const key = `${String(sampleSize)}:${String(reloads)}`;
    warehouseClient
      .sampleData({
        warehouseConnectionId: selection.warehouseId,
        schema: selection.schema,
        table: selection.table,
        sampleLimit: sampleSize,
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
  }, [warehouseClient, selection.warehouseId, selection.schema, selection.table, sampleSize, reloads]);

  const sample = loaded?.result.state === "ready" ? loaded.result.value : null;
  const sampleColumns: TableColumnsType<SampleRow> = (sample?.columns ?? table.columns.map((c) => c.name)).map(
    (name) => ({
      title: <ColumnQualityLabel target={selection} column={name} />,
      key: name,
      render: (_, row) => formatCell(row.values[name]),
    }),
  );
  const sampleRows: SampleRow[] = sample?.rows.map((values, index) => ({ key: index, values })) ?? [];

  return (
    <Card
      size="small"
      style={{ height: "100%", display: "flex", flexDirection: "column" }}
      // The body doesn't scroll itself: the tab bar stays pinned and only the
      // active tab's content scrolls (see the Tabs styles below).
      styles={{ body: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" } }}
      title={
        <Space wrap>
          {onBack && <Button icon={<ArrowLeftOutlined />} onClick={onBack} aria-label="Back to tree" />}
          {table.kind === "view" ? <EyeOutlined /> : <TableOutlined />}
          {label}
          {table.kind === "view" && <Tag>view</Tag>}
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
                columns={columnListColumns(selection)}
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
  const { user } = useSession();
  const userId = user?.userId;
  const isMobile = Grid.useBreakpoint().md === false;

  const [warehouses, setWarehouses] = useState<Loadable<Warehouse[]>>({ state: "loading" });
  // Description per warehouse id; missing means "not requested yet".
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
    const requestId = (requestIds.current.get(id) ?? 0) + 1;
    requestIds.current.set(id, requestId);
    setDescriptions((current) => ({ ...current, [id]: { state: "loading" } }));
    warehouseClient.describeWarehouse(id).then(
      (value) => {
        if (requestIds.current.get(id) !== requestId) return;
        setDescriptions((current) => ({ ...current, [id]: { state: "ready", value } }));
        const schemaKeys = value.schemas.map((schema) => toKey(["schema", id, schema.name]));
        setExpandedKeys((current) => [...new Set([...current, ...schemaKeys])]);
      },
      (error: unknown) => {
        if (requestIds.current.get(id) !== requestId) return;
        setDescriptions((current) => ({ ...current, [id]: { state: "error", message: errorMessage(error) } }));
      },
    );
    },
    [warehouseClient],
  );

  // Load the user's warehouses, then open the first one.
  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;
    warehouseClient.listWarehouses(userId).then(
      (list) => {
        if (cancelled) return;
        setWarehouses({ state: "ready", value: list });
        const first = list[0];
        if (first) {
          setExpandedKeys([toKey(["warehouse", first.warehouseConnectionId])]);
          loadDescription(first.warehouseConnectionId);
        }
      },
      (error: unknown) => {
        if (!cancelled) setWarehouses({ state: "error", message: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [warehouseClient, userId, loadDescription]);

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
    const description = descriptions[id];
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
        title: <TableQualityTitle target={{ warehouseId: id, schema: schema.name, table: table.name }} name={table.name} />,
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
            <Space size={4}>
              {warehouse.name}
              <Tag>{warehouse.environment}</Tag>
            </Space>
          ),
          icon: <CloudServerOutlined />,
          selectable: false,
          children: warehouseChildren(warehouse.warehouseConnectionId),
        }))
      : [];

  const selectedDescription = selection ? descriptions[selection.warehouseId] : undefined;
  const selectedTable =
    selection && selectedDescription?.state === "ready"
      ? selectedDescription.value.schemas
          .find((schema) => schema.name === selection.schema)
          ?.tables.find((table) => table.name === selection.table)
      : undefined;

  const treePanel = (
    <Card
      size="small"
      title="Warehouses"
      style={{ height: "100%", display: "flex", flexDirection: "column" }}
      styles={{ body: { flex: 1, minHeight: 0, overflow: "auto" } }}
    >
      <Tree.DirectoryTree
        expandAction="click"
        blockNode
        treeData={treeData}
        expandedKeys={expandedKeys}
        selectedKeys={
          selection ? [toKey(["table", selection.warehouseId, selection.schema, selection.table])] : []
        }
        onExpand={(keys, info) => {
          setExpandedKeys(keys.map(String));
          const key = parseKey(String(info.node.key));
          // Load a warehouse's description the first time it's opened.
          if (info.expanded && key[0] === "warehouse" && descriptions[key[1]] === undefined) {
            loadDescription(key[1]);
          }
        }}
        onSelect={(keys) => {
          const raw = keys[0];
          if (raw === undefined) return;
          const key = parseKey(String(raw));
          if (key[0] !== "table") return;
          setSelection({ warehouseId: key[1], schema: key[2], table: key[3] });
          setShowSampleOnMobile(true);
        }}
      />
    </Card>
  );

  const samplePanel =
    selection && selectedTable ? (
      <SampleViewer
        key={toKey(["table", selection.warehouseId, selection.schema, selection.table])}
        selection={selection}
        table={selectedTable}
        {...(isMobile
          ? {
              onBack: () => {
                setShowSampleOnMobile(false);
              },
            }
          : {})}
      />
    ) : (
      <Card size="small" style={{ height: "100%" }}>
        <Empty description="Select a table to see a data sample." />
      </Card>
    );

  // Mobile shows one panel: the sample viewer once a table is picked, else the tree.
  const mobilePanel =
    showSampleOnMobile && selection && selectedTable ? (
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
