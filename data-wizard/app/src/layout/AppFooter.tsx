/** Sticky footer with the project name, version, and repo link. */
import { Flex, Layout, Typography } from "antd";
import { GithubOutlined } from "@ant-design/icons";
import packageJson from "../../package.json";

/** Public repository for the project. */
export const REPO_URL = "https://github.com/Loren-Brown/Golden-Analytics-Take-Home";

const FOOTER_STYLE = { position: "sticky", bottom: 0, zIndex: 10 } as const;

/** Renders the footer. */
export function AppFooter(): React.JSX.Element {
  return (
    <Layout.Footer style={FOOTER_STYLE}>
      <Flex justify="center" gap="small" wrap>
        <Typography.Text type="secondary">Data Wizard v{packageJson.version}</Typography.Text>
        <Typography.Link href={REPO_URL} target="_blank" rel="noreferrer">
          <GithubOutlined /> GitHub
        </Typography.Link>
      </Flex>
    </Layout.Footer>
  );
}
