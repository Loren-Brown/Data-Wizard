/**
 * Floating form for pasting a private API key. Saves through the session,
 * which forwards to the UserClient (in memory until the User Service exists).
 */
import { useState } from "react";
import { Alert, App, Form, Input, Modal } from "antd";
import { useSession } from "../../state/SessionContext.tsx";

/** Form field values. */
interface ApiKeyFormValues {
  apiKey: string;
}

/** Props for {@link ApiKeyModal}. */
export interface ApiKeyModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Renders the API key modal form.
 * @param props - Visibility and close callback.
 */
export function ApiKeyModal({ open, onClose }: ApiKeyModalProps): React.JSX.Element {
  const { saveApiKey } = useSession();
  const { message } = App.useApp();
  const [form] = Form.useForm<ApiKeyFormValues>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Clears form state and closes the modal. */
  const close = (): void => {
    form.resetFields();
    setFailed(false);
    onClose();
  };

  /**
   * Saves the key. On failure the modal stays open with the text intact.
   * @param values - Validated form values.
   */
  const handleFinish = async (values: ApiKeyFormValues): Promise<void> => {
    setSaving(true);
    setFailed(false);
    try {
      await saveApiKey(values.apiKey);
      void message.success("API key saved");
      close();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Open API Key"
      open={open}
      okText="Save"
      confirmLoading={saving}
      onOk={() => {
        form.submit();
      }}
      onCancel={close}
      forceRender
    >
      <Form form={form} layout="vertical" onFinish={(values) => void handleFinish(values)} requiredMark={false}>
        {failed && (
          <Form.Item>
            <Alert type="error" showIcon title="Could not save the API key. Try again." />
          </Form.Item>
        )}
        <Form.Item
          label="API key"
          name="apiKey"
          rules={[{ required: true, whitespace: true, message: "Paste an API key" }]}
          extra="Paste your private key. It is saved to your user profile, never to browser storage."
        >
          <Input.TextArea rows={8} spellCheck={false} autoComplete="off" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
