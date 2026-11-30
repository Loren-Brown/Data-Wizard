/**
 * Floating "Connections" view for the signed-in user's warehouse connections,
 * backed by the users service. It shows a list with a "+" button to add one;
 * selecting a connection swaps to an edit form with Save and Cancel (plus
 * Delete). The view always reopens at the list.
 */
import { useEffect, useState } from "react";
import {
  Alert,
  App,
  Button,
  Empty,
  Flex,
  Form,
  Input,
  List,
  Modal,
  Popconfirm,
  Select,
  Spin,
  Tag,
  Typography,
} from "antd";
import { PlusOutlined } from "@ant-design/icons";
import { useServices } from "../../services/ServicesContext.tsx";
import { UserServiceError } from "../../services/user/http-user-client.ts";
import {
  ENVIRONMENTS,
  type Connection,
  type ConnectionFields,
} from "../../services/user/types.ts";
import { useSession } from "../../state/SessionContext.tsx";

/** Which screen the view is showing. */
type View = { mode: "list" } | { mode: "create" } | { mode: "edit"; connection: Connection };

/** Default fields for a new connection. */
const NEW_CONNECTION: ConnectionFields = { name: "", environment: "developer", address: "" };

/** Form fields the service may name in a validation error. */
const FORM_FIELDS = new Set(["name", "environment", "address"]);

/** Props for {@link ConnectionsModal}. */
export interface ConnectionsModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Renders the Connections view.
 * @param props - Visibility and close callback.
 */
export function ConnectionsModal({ open, onClose }: ConnectionsModalProps): React.JSX.Element {
  const { userClient } = useServices();
  const { user } = useSession();
  const { message } = App.useApp();
  const [form] = Form.useForm<ConnectionFields>();
  const [view, setView] = useState<View>({ mode: "list" });
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const userId = user?.userId;

  // Bumped to reload the list (after a save or delete, or on Retry).
  const [reloadToken, setReloadToken] = useState(0);

  // Load the user's connections whenever the view opens or a reload is
  // requested. State is set only in the promise callbacks, and a stale
  // response (view closed, or a newer reload) is ignored.
  useEffect(() => {
    if (!open || !userId) return;
    let cancelled = false;
    userClient.listConnections(userId).then(
      (list) => {
        if (cancelled) return;
        setConnections(list);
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

  /** Shows the spinner and loads the list again. */
  const reload = (): void => {
    setLoadFailed(false);
    setConnections(null);
    setReloadToken((token) => token + 1);
  };

  /**
   * Switches screens and resets any save error.
   * @param next - Screen to show.
   */
  const show = (next: View): void => {
    setSaveFailed(false);
    setView(next);
  };

  /** After a successful save or delete: confirm, reload, back to the list. */
  const finish = (text: string): void => {
    void message.success(text);
    show({ mode: "list" });
    reload();
  };

  /**
   * Saves the form: creates or updates. A service validation error is shown
   * on the field it names; anything else shows an inline error.
   * @param fields - Validated form values.
   */
  const handleSave = async (fields: ConnectionFields): Promise<void> => {
    if (!userId || view.mode === "list") return;
    setSaving(true);
    setSaveFailed(false);
    try {
      if (view.mode === "create") {
        await userClient.createConnection({ userId, ...fields });
      } else {
        await userClient.updateConnection(view.connection.id, fields);
      }
      finish("Connection saved");
    } catch (error) {
      if (error instanceof UserServiceError && error.field && FORM_FIELDS.has(error.field)) {
        form.setFields([{ name: error.field as keyof ConnectionFields, errors: [error.message] }]);
      } else {
        setSaveFailed(true);
      }
    } finally {
      setSaving(false);
    }
  };

  /** Deletes the connection being edited. */
  const handleDelete = async (): Promise<void> => {
    if (view.mode !== "edit") return;
    setSaving(true);
    try {
      await userClient.deleteConnection(view.connection.id);
      finish("Connection deleted");
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const formFooter =
    view.mode === "list" ? null : (
      <Flex justify="space-between" gap="small">
        <span>
          {view.mode === "edit" && (
            <Popconfirm
              title="Delete this connection?"
              okText="Yes, delete"
              okButtonProps={{ danger: true }}
              cancelText="No"
              onConfirm={() => void handleDelete()}
            >
              <Button danger disabled={saving}>
                Delete
              </Button>
            </Popconfirm>
          )}
        </span>
        <Flex gap="small">
          <Button
            onClick={() => {
              show({ mode: "list" });
            }}
          >
            Cancel
          </Button>
          <Button
            type="primary"
            loading={saving}
            onClick={() => {
              form.submit();
            }}
          >
            Save
          </Button>
        </Flex>
      </Flex>
    );

  return (
    <Modal
      title="Connections"
      open={open}
      onCancel={() => {
        // Reset so the view always reopens at the list, loading fresh data.
        show({ mode: "list" });
        setConnections(null);
        setLoadFailed(false);
        onClose();
      }}
      footer={formFooter}
      destroyOnHidden
    >
      {view.mode === "list" ? (
        <ConnectionList
          connections={connections}
          loadFailed={loadFailed}
          onRetry={reload}
          onAdd={() => {
            show({ mode: "create" });
          }}
          onSelect={(connection) => {
            show({ mode: "edit", connection });
          }}
        />
      ) : (
        <Form<ConnectionFields>
          // Remount per screen so the initial values match it.
          key={view.mode === "edit" ? view.connection.id : "new"}
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={view.mode === "edit" ? view.connection : NEW_CONNECTION}
          onFinish={(fields) => void handleSave(fields)}
        >
          <Typography.Title level={5} style={{ marginTop: 0 }}>
            {view.mode === "edit" ? "Edit connection" : "New connection"}
          </Typography.Title>
          {saveFailed && (
            <Form.Item>
              <Alert type="error" showIcon title="Could not save the connection. Try again." />
            </Form.Item>
          )}
          <Form.Item
            label="Name"
            name="name"
            rules={[{ required: true, whitespace: true, message: "Enter a name" }]}
          >
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item label="Environment" name="environment" rules={[{ required: true }]}>
            <Select options={ENVIRONMENTS.map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item
            label="Address"
            name="address"
            rules={[{ required: true, whitespace: true, message: "Enter an address" }]}
            extra="For example postgresql://user@host:5432/database"
          >
            <Input autoComplete="off" spellCheck={false} />
          </Form.Item>
        </Form>
      )}
    </Modal>
  );
}

/** Props for {@link ConnectionList}. */
interface ConnectionListProps {
  /** `null` while loading. */
  connections: Connection[] | null;
  loadFailed: boolean;
  onRetry: () => void;
  onAdd: () => void;
  onSelect: (connection: Connection) => void;
}

/**
 * The list screen: connections, the "+" button, and loading, empty, and
 * error states.
 * @param props - Data and callbacks.
 */
function ConnectionList(props: ConnectionListProps): React.JSX.Element {
  if (props.loadFailed) {
    return (
      <Alert
        type="error"
        showIcon
        title="Could not load connections."
        action={<Button onClick={props.onRetry}>Retry</Button>}
      />
    );
  }
  if (props.connections === null) {
    return (
      <Flex justify="center" style={{ padding: 24 }}>
        <Spin />
      </Flex>
    );
  }
  return (
    <Flex vertical gap="middle">
      <Flex justify="flex-end">
        <Button icon={<PlusOutlined />} aria-label="Add connection" onClick={props.onAdd}>
          Add
        </Button>
      </Flex>
      {props.connections.length === 0 ? (
        <Empty description="No connections yet" />
      ) : (
        <List
          bordered
          dataSource={props.connections}
          rowKey={(connection) => connection.id}
          renderItem={(connection) => (
            <List.Item
              onClick={() => {
                props.onSelect(connection);
              }}
              style={{ cursor: "pointer" }}
            >
              <List.Item.Meta
                title={
                  <Flex gap="small" align="center">
                    <Typography.Text strong>{connection.name}</Typography.Text>
                    <Tag>{connection.environment}</Tag>
                  </Flex>
                }
                description={connection.address}
              />
            </List.Item>
          )}
        />
      )}
    </Flex>
  );
}
