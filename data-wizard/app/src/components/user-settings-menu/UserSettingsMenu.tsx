/**
 * Header dropdown with the user's settings. Toggles keep the dropdown open;
 * actions (Open API Key, Sign out) close it.
 */
import { useState } from "react";
import { Button, Dropdown } from "antd";
import { UserOutlined } from "@ant-design/icons";
import { useSession } from "../../state/SessionContext.tsx";
import { useSettingsMenu } from "./useSettingsMenu.tsx";

/** Props for {@link UserSettingsMenu}. */
export interface UserSettingsMenuProps {
  /** Opens the API key form. */
  onOpenApiKey: () => void;
}

/**
 * Renders the settings trigger button and its dropdown.
 * @param props - Callback that opens the API key form.
 */
export function UserSettingsMenu({ onOpenApiKey }: UserSettingsMenuProps): React.JSX.Element {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const menu = useSettingsMenu({
    onOpenApiKey,
    onClose: () => {
      setOpen(false);
    },
  });

  return (
    <Dropdown
      menu={menu}
      trigger={["click"]}
      open={open}
      onOpenChange={(next, info) => {
        // Menu clicks are handled by the menu itself; only the trigger and
        // outside clicks open or close the dropdown here.
        if (info.source === "trigger") setOpen(next);
      }}
    >
      <Button
        ghost
        shape="circle"
        icon={<UserOutlined />}
        aria-label={`User settings for ${user?.displayName ?? ""}`}
      />
    </Dropdown>
  );
}
