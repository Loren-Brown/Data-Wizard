/**
 * Dev-only Service Status page. One line per backend service, prefixed with
 * a coloured dot for its health, re-checked every 5 seconds. A toast appears
 * in the top right when a service becomes unhealthy (see `useServiceHealth`).
 */
import { Badge, Flex, List, Typography, type BadgeProps } from "antd";
import {
  HEALTH_POLL_INTERVAL_MS,
  useServiceHealth,
  type ServiceStatus,
} from "../../services/health/useServiceHealth.ts";

/** Dot colour (Ant Design badge status) and label for each state. */
const STATE_DISPLAY: Record<
  ServiceStatus["state"],
  { dot: NonNullable<BadgeProps["status"]>; label: string }
> = {
  checking: { dot: "processing", label: "Checking" },
  ok: { dot: "success", label: "Healthy" },
  unavailable: { dot: "error", label: "Unavailable" },
};

/**
 * One service as a single line: dot, name, state, each dependency, last check.
 * @param props - The service's current status.
 */
function StatusLine({ status }: { status: ServiceStatus }): React.JSX.Element {
  const display = STATE_DISPLAY[status.state];
  return (
    <Flex align="center" gap="middle" wrap style={{ width: "100%" }}>
      <Badge status={display.dot} aria-label={display.label} />
      <Typography.Text strong title={status.service.description}>
        {status.service.name}
      </Typography.Text>
      <Typography.Text>{display.label}</Typography.Text>
      {status.dependencies?.map((dependency) => (
        <Typography.Text key={dependency.name} type="secondary">
          {`${dependency.name}: ${dependency.state}`}
        </Typography.Text>
      ))}
      {status.checkedAt && (
        <Typography.Text type="secondary">
          Checked at {status.checkedAt.toLocaleTimeString()}
        </Typography.Text>
      )}
    </Flex>
  );
}

/** Renders the Status page. */
export function StatusView(): React.JSX.Element {
  const statuses = useServiceHealth();
  const seconds = String(HEALTH_POLL_INTERVAL_MS / 1000);

  return (
    <>
      <Typography.Paragraph type="secondary">Checked every {seconds} seconds.</Typography.Paragraph>
      <List
        bordered
        size="small"
        dataSource={statuses}
        rowKey={(status) => status.service.key}
        renderItem={(status) => (
          <List.Item>
            <StatusLine status={status} />
          </List.Item>
        )}
      />
    </>
  );
}
