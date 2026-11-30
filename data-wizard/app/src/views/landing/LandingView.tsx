/** Landing page: project description and a placeholder for the tour video. */
import { Card, Empty, Flex, Typography } from "antd";

/** Renders the landing page. */
export function LandingView(): React.JSX.Element {
  return (
    <Flex vertical gap="large">
      <Typography>
        <Typography.Title>Data Wizard</Typography.Title>
        <Typography.Paragraph>
          A no-code agentic web application for creating and managing data transforms.
        </Typography.Paragraph>
        <Typography.Paragraph>
          Explore your warehouse schema, check column data quality, and describe the transforms you
          want in plain language. The agent turns them into SQL functions and views you can review
          and export.
        </Typography.Paragraph>
      </Typography>
      <Card title="App tour">
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="App tour video coming soon" />
      </Card>
    </Flex>
  );
}
