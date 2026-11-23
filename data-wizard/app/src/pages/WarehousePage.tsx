import { Alert, Badge, Breadcrumb, Card, ConfigProvider, Descriptions, Empty, Flex, Layout, Menu, Spin, Tree, theme } from "antd";
import { useCallback, useEffect, useState } from "react";
import {
  fetchWarehouseSchemas,
  fetchWarehouseStatus,
  fetchWarehouses,
  type SchemaTables,
  type Warehouse,
  type WarehouseStatus,
} from "../api";
import { usePolling } from "../hooks/usePolling";

type Statuses = Record<string, WarehouseStatus>;

const dotFor = (status?: WarehouseStatus) =>
  !status ? "default" : status.status === "online" ? "success" : "error";

function StatusBadge({ status }: { status?: WarehouseStatus }) {
  if (!status) return <Badge status="processing" text="Checking..." />;
  if (status.status === "online") {
    const latency = status.latencyMs === undefined ? "" : ` (${status.latencyMs} ms)`;
    return <Badge status="success" text={`Online${latency}`} />;
  }
  return <Badge status="error" text="Offline" />;
}

const toTreeData = (schemas: SchemaTables[]) =>
  schemas.map(({ schema, tables }) => ({
    key: schema,
    title: schema,
    children: tables.map((table) => ({ key: `${schema}.${table.name}`, title: table.name, isLeaf: true })),
  }));

const checkStatus = (id: string): Promise<WarehouseStatus> =>
  fetchWarehouseStatus(id).catch(
    (err: Error): WarehouseStatus => ({ id, status: "offline", checkedAt: new Date().toISOString(), error: err.message }),
  );

function WarehouseDetails({ warehouse, status }: { warehouse: Warehouse; status?: WarehouseStatus }) {
  const [schemas, setSchemas] = useState<SchemaTables[]>();
  const online = status?.status === "online";

  useEffect(() => {
    setSchemas(undefined);
    if (!online) return;
    let cancelled = false;
    fetchWarehouseSchemas(warehouse.id)
      .then((result) => !cancelled && setSchemas(result))
      .catch(() => !cancelled && setSchemas(undefined));
    return () => {
      cancelled = true;
    };
  }, [warehouse.id, online]);

  return (
    <Flex vertical gap="large">
      <Descriptions
        title={warehouse.name}
        column={1}
        items={[
          { key: "connection", label: "Connection", children: <StatusBadge status={status} /> },
          { key: "type", label: "Type", children: warehouse.type },
        ]}
      />
      {status?.status === "offline" && (
        <Alert
          type="warning"
          showIcon
          title="Warehouse unavailable"
          description={status.error ?? "This warehouse is offline."}
        />
      )}
      {online && !schemas && <Spin />}
      {online && schemas && <Tree treeData={toTreeData(schemas)} defaultExpandAll showLine />}
    </Flex>
  );
}

export function WarehousePage({ pollIntervalMs = 5000 }: { pollIntervalMs?: number }) {
  const { token } = theme.useToken();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [listError, setListError] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const [statuses, setStatuses] = useState<Statuses>({});

  useEffect(() => {
    fetchWarehouses()
      .then(setWarehouses)
      .catch((err: Error) => setListError(err.message));
  }, []);

  const refreshStatuses = useCallback(async () => {
    const results = await Promise.all(warehouses.map((w) => checkStatus(w.id)));
    setStatuses(Object.fromEntries(results.map((s) => [s.id, s])));
  }, [warehouses]);
  usePolling(refreshStatuses, pollIntervalMs, warehouses.length > 0);

  const selected = warehouses.find((w) => w.id === selectedId);

  return (
    <Flex vertical gap="middle">
      <Breadcrumb items={[{ title: "Warehouse Explorer" }, ...(selected ? [{ title: selected.name }] : [])]} />
      {listError && <Alert type="error" title="Could not load warehouses" description={listError} />}
      <Card variant="borderless">
        <ConfigProvider theme={{ components: { Layout: { bodyBg: token.colorBgContainer } } }}>
          <Layout hasSider>
            <Layout.Sider theme="light" width={320}>
              <Menu
                mode="inline"
                selectedKeys={selectedId ? [selectedId] : []}
                onClick={({ key }) => setSelectedId(key)}
                items={warehouses.map((w) => ({
                  key: w.id,
                  icon: <Badge status={dotFor(statuses[w.id])} />,
                  label: w.name,
                }))}
              />
            </Layout.Sider>
            <Layout.Content style={{ paddingInline: token.paddingLG }}>
              {selected ? (
                <WarehouseDetails key={selected.id} warehouse={selected} status={statuses[selected.id]} />
              ) : (
                <Empty description="Select a warehouse to browse its schemas and tables" />
              )}
            </Layout.Content>
          </Layout>
        </ConfigProvider>
      </Card>
    </Flex>
  );
}
