/** Placeholder for the dev-only Service Status page. */
import { Empty, Typography } from "antd";

/** Renders the Status placeholder. */
export function StatusView(): React.JSX.Element {
  return (
    <>
      <Typography.Title level={2}>Service Status</Typography.Title>
      <Empty description="Service health checks arrive once the services expose health endpoints." />
    </>
  );
}
