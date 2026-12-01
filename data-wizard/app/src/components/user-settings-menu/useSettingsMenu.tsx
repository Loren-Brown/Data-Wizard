/**
 * Builds the user settings menu items and click handling. Shared by the
 * desktop dropdown and the mobile drawer so both stay identical.
 */
import { App, Flex, Switch, type MenuProps } from "antd";
import { ApiOutlined, KeyOutlined, LogoutOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router";
import { useSession } from "../../state/SessionContext.tsx";

/** Menu keys for the settings items. */
export const SETTINGS_KEYS = {
  darkMode: "dark-mode",
  devMode: "dev-mode",
  connections: "connections",
  openAiKey: "open-ai-key",
  signOut: "sign-out",
} as const;

/** Keys whose click should close the surrounding dropdown or drawer. */
const CLOSING_KEYS: ReadonlySet<string> = new Set([
  SETTINGS_KEYS.connections,
  SETTINGS_KEYS.openAiKey,
  SETTINGS_KEYS.signOut,
]);

/** Options for {@link useSettingsMenu}. */
export interface SettingsMenuOptions {
  /** Opens the Connections view. */
  onOpenConnections: () => void;
  /** Opens the Open Router key form. */
  onOpenOpenAiKey: () => void;
  /** Called after a click that should close the container. */
  onClose: () => void;
}

/**
 * Returns Ant Design menu props for the settings items.
 *
 * Toggle rows hold a display-only Switch; the click bubbles to the menu item,
 * which flips the preference once and leaves the container open.
 * @param options - Callbacks for the Open Router key form and closing the container.
 */
export function useSettingsMenu({
  onOpenConnections,
  onOpenOpenAiKey,
  onClose,
}: SettingsMenuOptions): MenuProps {
  const session = useSession();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const preferences = session.user?.preferences ?? { darkMode: false, devMode: false };

  /**
   * Runs a preference save and reports failures without throwing.
   * @param save - The save to run.
   */
  const savePreference = (save: Promise<void>): void => {
    save.catch(() => {
      void message.error("Could not save the setting. Try again.");
    });
  };

  /** Renders a label with an inline switch reflecting the current value. */
  const toggleLabel = (label: string, checked: boolean): React.JSX.Element => (
    <Flex justify="space-between" align="center" gap="middle">
      <span>{label}</span>
      <Switch size="small" checked={checked} aria-label={label} />
    </Flex>
  );

  const items: MenuProps["items"] = [
    { key: SETTINGS_KEYS.darkMode, label: toggleLabel("Dark mode", preferences.darkMode) },
    { key: SETTINGS_KEYS.devMode, label: toggleLabel("Dev mode", preferences.devMode) },
    { type: "divider" },
    {
      key: SETTINGS_KEYS.connections,
      icon: <ApiOutlined />,
      label: "Connections",
    },
    { key: SETTINGS_KEYS.openAiKey, icon: <KeyOutlined />, label: "Open Router Key" },
    { type: "divider" },
    { key: SETTINGS_KEYS.signOut, icon: <LogoutOutlined />, label: "Sign out", danger: true },
  ];

  const onClick: MenuProps["onClick"] = ({ key }) => {
    if (CLOSING_KEYS.has(key)) onClose();
    switch (key) {
      case SETTINGS_KEYS.darkMode:
        savePreference(session.setDarkMode(!preferences.darkMode));
        break;
      case SETTINGS_KEYS.devMode:
        savePreference(session.setDevMode(!preferences.devMode));
        break;
      case SETTINGS_KEYS.connections:
        onOpenConnections();
        break;
      case SETTINGS_KEYS.openAiKey:
        onOpenOpenAiKey();
        break;
      case SETTINGS_KEYS.signOut:
        session.signOut();
        void navigate("/sign-in");
        break;
      default:
        break;
    }
  };

  return { items, onClick, selectable: false };
}
