/**
 * Emulated sign-in. The user is looked up by email; the password is accepted
 * but ignored. There is no real authentication.
 */
import { useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, Card, Flex, Form, Input, Layout, Typography } from "antd";
import { loadConfig } from "../../config.ts";
import { SEED_USERS } from "../../services/user/mock-user-client.ts";
import { useSession } from "../../state/SessionContext.tsx";
import { UnknownUserError } from "../../state/errors.ts";

/** Form field values. */
interface SignInValues {
  email: string;
  password?: string;
}

/** Renders the full-page sign-in form. */
export function SignInView(): React.JSX.Element {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const showDemoAccounts = loadConfig().useMockServices;

  /**
   * Signs in and goes to the landing page, or shows an inline error.
   * @param values - Validated form values.
   */
  const handleFinish = async (values: SignInValues): Promise<void> => {
    setSubmitting(true);
    setError(null);
    try {
      await signIn(values.email);
      void navigate("/", { replace: true });
    } catch (caught) {
      setError(
        caught instanceof UnknownUserError
          ? "No user found for that email."
          : "Sign-in failed. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Flex flex={1} align="center" justify="center" style={{ padding: 16 }}>
        <Card title="Sign in to Data Wizard" style={{ width: "100%", maxWidth: 400 }}>
          <Form<SignInValues> layout="vertical" onFinish={(values) => void handleFinish(values)} requiredMark={false}>
            {error && (
              <Form.Item>
                <Alert type="error" showIcon title={error} />
              </Form.Item>
            )}
            <Form.Item
              label="Email"
              name="email"
              rules={[{ required: true, type: "email", message: "Enter a valid email address" }]}
            >
              <Input autoComplete="email" />
            </Form.Item>
            <Form.Item label="Password" name="password">
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={submitting}>
              Sign in
            </Button>
          </Form>
          {showDemoAccounts && (
            <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0 }}>
              Demo accounts: {SEED_USERS.map((user) => user.email).join(", ")}. Any password works.
            </Typography.Paragraph>
          )}
        </Card>
      </Flex>
    </Layout>
  );
}
