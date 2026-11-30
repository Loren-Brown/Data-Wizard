/**
 * Floating form for pasting a private OpenAI API key. The key is saved in
 * this browser only (see `state/open-ai-key-storage.ts`); it is never sent to the
 * Data Wizard services.
 */
import { useState } from "react";
import { Alert, App, Form, Input, Modal } from "antd";
import { saveOpenAiKey } from "../../state/open-ai-key-storage.ts";
import { useSession } from "../../state/SessionContext.tsx";

/** Form field values. */
interface OpenAiKeyFormValues {
  openAiKey: string;
}

/** Props for {@link OpenAiKeyModal}. */
export interface OpenAiKeyModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Renders the Open AI key modal form.
 * @param props - Visibility and close callback.
 */
export function OpenAiKeyModal({ open, onClose }: OpenAiKeyModalProps): React.JSX.Element {
  const { user } = useSession();
  const { message } = App.useApp();
  const [form] = Form.useForm<OpenAiKeyFormValues>();
  const [failed, setFailed] = useState(false);

  /** Clears form state and closes the modal. */
  const close = (): void => {
    form.resetFields();
    setFailed(false);
    onClose();
  };

  /**
   * Saves the key in browser storage. On failure the modal stays open with
   * the text intact.
   * @param values - Validated form values.
   */
  const handleFinish = (values: OpenAiKeyFormValues): void => {
    setFailed(false);
    try {
      if (!user) throw new Error("No user is signed in");
      saveOpenAiKey(user.userId, values.openAiKey);
      void message.success("Open AI key saved");
      close();
    } catch {
      setFailed(true);
    }
  };

  return (
    <Modal
      title="Open AI Key"
      open={open}
      okText="Save"
      onOk={() => {
        form.submit();
      }}
      onCancel={close}
      // Mounted only while open, so its title id never collides with another modal.
      destroyOnHidden
    >
      <Form form={form} layout="vertical" onFinish={handleFinish} requiredMark={false}>
        {failed && (
          <Form.Item>
            <Alert type="error" showIcon title="Could not save the Open AI key. Try again." />
          </Form.Item>
        )}
        <Form.Item
          label="Open AI key"
          name="openAiKey"
          rules={[{ required: true, whitespace: true, message: "Paste an Open AI key" }]}
          extra="Paste your private key. It is stored in this browser only and never sent to the Data Wizard services."
        >
          <Input.TextArea rows={8} spellCheck={false} autoComplete="off" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
