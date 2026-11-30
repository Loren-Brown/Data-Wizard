/** Placeholder for the Warehouse Explorer (built in the Warehouse Service plan). */
import { Empty, Typography } from "antd";

/** Renders the Explorer placeholder. */
export function ExplorerView(): React.JSX.Element {
  return (
    <>
      <Typography.Title level={2}>Warehouse Explorer</Typography.Title>
      <Empty description="The explorer arrives with the Warehouse Service." />
    </>
  );
}
