/** 404 page for unknown routes. */
import { useNavigate } from "react-router";
import { Button, Layout, Result } from "antd";

/** Renders the Not Found page with a link home. */
export function NotFoundView(): React.JSX.Element {
  const navigate = useNavigate();
  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Result
        status="404"
        title="Page not found"
        subTitle="The page you are looking for does not exist."
        extra={
          <Button type="primary" onClick={() => void navigate("/")}>
            Back home
          </Button>
        }
      />
    </Layout>
  );
}
