import { Badge, Card, Flex, Table, Typography } from "antd";
import { useCallback, useState } from "react";
import { SERVICES, checkServiceHealth, type ServiceHealth } from "../api";
import { usePolling } from "../hooks/usePolling";

const STATE_BADGE = {
  healthy: { status: "success", text: "Healthy" },
  degraded: { status: "warning", text: "Degraded" },
  unreachable: { status: "error", text: "Unreachable" },
} as const;

const COLUMNS = [
  { title: "Service", dataIndex: "service", key: "service" },
  {
    title: "Status",
    key: "state",
    render: (_: unknown, row: ServiceHealth) => <Badge {...STATE_BADGE[row.state]} />,
  },
  {
    title: "Response time",
    key: "latency",
    render: (_: unknown, row: ServiceHealth) => (row.latencyMs === undefined ? "-" : `${row.latencyMs} ms`),
  },
  {
    title: "Details",
    key: "errors",
    render: (_: unknown, row: ServiceHealth) =>
      row.errors.length === 0 ? (
        "-"
      ) : (
        <Flex vertical>
          {row.errors.map((error) => (
            <Typography.Text key={error} type="danger">
              {error}
            </Typography.Text>
          ))}
        </Flex>
      ),
  },
  {
    title: "Last checked",
    key: "checkedAt",
    render: (_: unknown, row: ServiceHealth) => new Date(row.checkedAt).toLocaleTimeString(),
  },
];

export function StatusPage({ pollIntervalMs = 5000 }: { pollIntervalMs?: number }) {
  const [rows, setRows] = useState<ServiceHealth[]>([]);

  const refresh = useCallback(async () => {
    setRows(await Promise.all(SERVICES.map(checkServiceHealth)));
  }, []);
  usePolling(refresh, pollIntervalMs);

  return (
    <Card title="Service Status" extra={`Refreshes every ${pollIntervalMs / 1000}s`}>
      <Table<ServiceHealth>
        rowKey="service"
        columns={COLUMNS}
        dataSource={rows}
        loading={rows.length === 0}
        pagination={false}
        scroll={{ x: "max-content" }}
      />
    </Card>
  );
}
