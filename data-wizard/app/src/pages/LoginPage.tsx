import { Button, Card, Flex, Form, Input, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { useSession } from "../session";

export function LoginPage() {
  const { login } = useSession();
  const navigate = useNavigate();

  return (
    <Flex vertical justify="center" align="center" style={{ minHeight: "100vh" }}>
      <Card title="Sign in to Data Wizard" style={{ width: 400, maxWidth: "100%" }}>
        <Typography.Paragraph type="secondary">
          POC login: any email and password signs you in as Loren Brown.
        </Typography.Paragraph>
        <Form
          layout="vertical"
          initialValues={{ email: "loren.brown@realfakedomain.com", password: "password" }}
          onFinish={() => {
            login();
            void navigate("/", { replace: true });
          }}
        >
          <Form.Item label="Email" name="email">
            <Input autoComplete="username" />
          </Form.Item>
          <Form.Item label="Password" name="password">
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" block>
              Sign in
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </Flex>
  );
}
