/**
 * Floating form for the user's agent settings: the model Gandolf uses and the
 * user's private API key. The agent reaches models through OpenRouter, so the
 * key is an OpenRouter key and the models are OpenRouter model IDs. Both are saved through the users
 * service, which stores the key encrypted and never sends it back: the form
 * only ever sees whether a key is saved and its last 4 characters.
 */
import { useEffect, useState } from "react";
import { Alert, App, Button, Flex, Form, Input, Modal, Select, Spin, Typography } from "antd";
import { useServices } from "../../services/ServicesContext.tsx";
import type { AgentSettings } from "../../services/user/types.ts";
import { useSession } from "../../state/SessionContext.tsx";
import { AGENT_MODELS, DEFAULT_AGENT_MODEL, type AgentModelOption } from "./agent-models.ts";

/** Form field values. */
interface AgentSettingsFormValues {
  model: string;
  /** New key; blank keeps the saved key. */
  apiKey?: string;
}

/** Props for {@link OpenAiKeyModal}. */
export interface OpenAiKeyModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Returns the localStorage key where earlier versions of this form kept the
 * key in the browser. Saving removes that old copy.
 * @param userId - User UUID.
 */
export function legacyKeyStorageKey(userId: string): string {
  return `data-wizard.openAiKey.${userId}`;
}

/**
 * Removes a key saved in this browser by earlier versions. Storage errors
 * are ignored: there is nothing useful to tell the user.
 * @param userId - User UUID.
 */
function removeLegacyKey(userId: string): void {
  try {
    window.localStorage.removeItem(legacyKeyStorageKey(userId));
  } catch {
    // Storage unavailable: nothing to clean up.
  }
}

/** Picker options: the label is shown when selected, the note only in the list. */
const MODEL_OPTIONS = AGENT_MODELS.map((model) => ({ value: model.id, label: model.label, note: model.note }));

/**
 * Renders one option in the open model picker: name and one-line note.
 * @param option - The option being rendered.
 * @param option.data - The option's data, including its note.
 */
function renderModelOption(option: { data: Pick<AgentModelOption, "label" | "note"> }): React.JSX.Element {
  return (
    <Flex vertical>
      <span>{option.data.label}</span>
      <Typography.Text type="secondary">{option.data.note}</Typography.Text>
    </Flex>
  );
}

/**
 * Builds the help text under the key box.
 * @param settings - Loaded settings.
 */
function keyHelp(settings: AgentSettings): string {
  if (!settings.hasApiKey) {
    return (
      "Paste your private OpenRouter API key (openrouter.ai/keys). The Data Wizard users service " +
      "stores it encrypted and never shows it again."
    );
  }
  const saved = settings.apiKeyHint ? `A key ending in …${settings.apiKeyHint} is saved.` : "A key is saved.";
  return `${saved} Leave blank to keep it, or paste a new one to replace it.`;
}

/**
 * Renders the Open Router Key modal form.
 * @param props - Visibility and close callback.
 */
export function OpenAiKeyModal({ open, onClose }: OpenAiKeyModalProps): React.JSX.Element {
  const { userClient } = useServices();
  const { user } = useSession();
  const { message } = App.useApp();
  const [form] = Form.useForm<AgentSettingsFormValues>();
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [removing, setRemoving] = useState(false);
  const userId = user?.userId;

  // Bumped by Retry to load the settings again.
  const [reloadToken, setReloadToken] = useState(0);

  // Load the settings each time the form opens (or on Retry). State is set
  // only in the promise callbacks, and a stale response is ignored.
  useEffect(() => {
    if (!open || !userId) return;
    let cancelled = false;
    userClient.getAgentSettings(userId).then(
      (loaded) => {
        if (cancelled) return;
        setSettings(loaded);
        setLoadFailed(false);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, userId, userClient, reloadToken]);

  /** Clears all form state and closes the modal. */
  const close = (): void => {
    form.resetFields();
    setSettings(null);
    setLoadFailed(false);
    setSaveFailed(false);
    onClose();
  };

  /** Shows the spinner and loads the settings again. */
  const retry = (): void => {
    setLoadFailed(false);
    setReloadToken((token) => token + 1);
  };

  /**
   * Saves the model and, when given, the new key. On failure the modal stays
   * open with the input intact.
   * @param values - Validated form values.
   */
  const handleFinish = async (values: AgentSettingsFormValues): Promise<void> => {
    if (!userId) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const apiKey = values.apiKey?.trim() ?? "";
      await userClient.saveAgentSettings(userId, apiKey === "" ? { model: values.model } : { model: values.model, apiKey });
      removeLegacyKey(userId);
      void message.success("Agent settings saved");
      close();
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  /** Removes the saved key, keeping the model, and updates the form. */
  const removeKey = async (): Promise<void> => {
    if (!userId) return;
    setRemoving(true);
    setSaveFailed(false);
    try {
      await userClient.removeAgentApiKey(userId);
      removeLegacyKey(userId);
      setSettings((current) => (current ? { ...current, hasApiKey: false, apiKeyHint: null } : current));
      void message.success("Saved key removed");
    } catch {
      setSaveFailed(true);
    } finally {
      setRemoving(false);
    }
  };

  /** The modal body: spinner, load error, or the form. */
  const renderBody = (): React.JSX.Element => {
    if (loadFailed) {
      return (
        <Alert
          type="error"
          showIcon
          title="Could not load your agent settings."
          action={
            <Button size="small" onClick={retry}>
              Retry
            </Button>
          }
        />
      );
    }
    if (!settings) {
      return (
        <Flex justify="center">
          <Spin />
        </Flex>
      );
    }
    return (
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ model: settings.model ?? DEFAULT_AGENT_MODEL }}
        onFinish={(values) => void handleFinish(values)}
      >
        {saveFailed && (
          <Form.Item>
            <Alert type="error" showIcon title="Could not save your agent settings. Try again." />
          </Form.Item>
        )}
        <Form.Item
          label="Model"
          name="model"
          rules={[{ required: true, message: "Choose a model" }]}
          extra="The model the agent uses, through OpenRouter."
        >
          <Select options={MODEL_OPTIONS} optionRender={renderModelOption} />
        </Form.Item>
        <Form.Item
          label="Open Router key"
          name="apiKey"
          rules={settings.hasApiKey ? [] : [{ required: true, whitespace: true, message: "Paste an Open Router key" }]}
          extra={keyHelp(settings)}
        >
          <Input.Password autoComplete="off" spellCheck={false} />
        </Form.Item>
        {settings.hasApiKey && (
          <Button danger loading={removing} onClick={() => void removeKey()}>
            Remove saved key
          </Button>
        )}
      </Form>
    );
  };

  return (
    <Modal
      title="Open Router Key"
      open={open}
      okText="Save"
      okButtonProps={{ disabled: !settings, loading: saving }}
      onOk={() => {
        form.submit();
      }}
      onCancel={close}
      // Mounted only while open, so its title id never collides with another modal.
      destroyOnHidden
    >
      {renderBody()}
    </Modal>
  );
}
