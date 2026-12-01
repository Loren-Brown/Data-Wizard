/**
 * App shell: sticky header with tabs and user settings, routed content, and a
 * sticky footer. Below the `md` breakpoint the tabs and settings move into a
 * hamburger drawer.
 */
import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import {
  Button,
  ConfigProvider,
  Divider,
  Drawer,
  Flex,
  Grid,
  Layout,
  Menu,
  Typography,
  type MenuProps,
} from "antd";
import { MenuOutlined } from "@ant-design/icons";
import { OpenAiKeyModal } from "../components/open-ai-key-modal/OpenAiKeyModal.tsx";
import { ConnectionsModal } from "../components/connections-modal/ConnectionsModal.tsx";
import { UserSettingsMenu } from "../components/user-settings-menu/UserSettingsMenu.tsx";
import { useSettingsMenu } from "../components/user-settings-menu/useSettingsMenu.tsx";
import { useSession } from "../state/SessionContext.tsx";
import { HEADER_THEME } from "../theme/theme.ts";
import { AppFooter } from "./AppFooter.tsx";
import { activeTabKey, visibleTabs } from "./navigation.ts";

// Sticky positioning is the only layout styling; it follows the Ant Design
// "fixed header" example. Everything else uses toolkit defaults.
/** Menu click handler for tab menus (never undefined). */
type TabClickHandler = NonNullable<MenuProps["onClick"]>;
/** Menu items for tab menus (never undefined). */
type TabItems = NonNullable<MenuProps["items"]>;

const HEADER_STYLE = { position: "sticky", top: 0, zIndex: 10, width: "100%" } as const;
/**
 * The layout is exactly one viewport tall and the content area scrolls on its
 * own, so header and footer stay put and a view can fill the remaining height
 * (the Explorer's panels use `flex: 1`). Content is a flex column for that.
 */
const LAYOUT_STYLE = { height: "100dvh" } as const;
const CONTENT_STYLE = {
  padding: 24,
  overflow: "auto",
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
} as const;

/** Renders the layout around the active child route. */
export function AppLayout(): React.JSX.Element {
  const { user } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openAiKeyOpen, setOpenAiKeyOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);

  // `md` is undefined before the first measurement; treat that as desktop.
  const isMobile = screens.md === false;
  const tabs = visibleTabs(user?.preferences.devMode ?? false);
  const tabItems: TabItems = tabs.map((tab) => ({ key: tab.path, label: tab.label }));
  const selectedKeys = [activeTabKey(location.pathname)];

  /** Navigates to the clicked tab and closes the drawer if open. */
  const onTabClick: TabClickHandler = ({ key }) => {
    setDrawerOpen(false);
    void navigate(key);
  };

  const openOpenAiKey = (): void => {
    setOpenAiKeyOpen(true);
  };
  const openConnections = (): void => {
    setConnectionsOpen(true);
  };

  return (
    <Layout style={LAYOUT_STYLE}>
      {/* The header is navy in both modes, so it always uses the dark theme. */}
      <ConfigProvider theme={HEADER_THEME}>
        <Layout.Header style={HEADER_STYLE}>
          <Flex align="center" gap="large" style={{ height: "100%" }}>
            {isMobile && (
              <Button
                ghost
                icon={<MenuOutlined />}
                aria-label="Open navigation"
                onClick={() => {
                  setDrawerOpen(true);
                }}
              />
            )}
            <Typography.Text strong style={{ whiteSpace: "nowrap" }}>
              Data Wizard
            </Typography.Text>
            {!isMobile && (
              <>
                <nav aria-label="Main navigation" style={{ flex: 1, minWidth: 0 }}>
                  <Menu
                    theme="dark"
                    mode="horizontal"
                    items={tabItems}
                    selectedKeys={selectedKeys}
                    onClick={onTabClick}
                    disabledOverflow
                  />
                </nav>
                <UserSettingsMenu onOpenConnections={openConnections} onOpenOpenAiKey={openOpenAiKey} />
              </>
            )}
          </Flex>
        </Layout.Header>
      </ConfigProvider>

      <Layout.Content style={CONTENT_STYLE}>
        <Outlet />
      </Layout.Content>

      <AppFooter />

      {isMobile && (
        <MobileDrawer
          open={drawerOpen}
          onClose={() => {
            setDrawerOpen(false);
          }}
          tabItems={tabItems}
          selectedKeys={selectedKeys}
          onTabClick={onTabClick}
          onOpenConnections={openConnections}
          onOpenOpenAiKey={openOpenAiKey}
        />
      )}

      <ConnectionsModal
        open={connectionsOpen}
        onClose={() => {
          setConnectionsOpen(false);
        }}
      />

      <OpenAiKeyModal
        open={openAiKeyOpen}
        onClose={() => {
          setOpenAiKeyOpen(false);
        }}
      />
    </Layout>
  );
}

/** Props for {@link MobileDrawer}. */
interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  tabItems: TabItems;
  selectedKeys: string[];
  onTabClick: TabClickHandler;
  onOpenConnections: () => void;
  onOpenOpenAiKey: () => void;
}

/**
 * Hamburger drawer with the tabs and the user settings (mobile only).
 * Unmounted with the mobile layout, so widening the window closes it.
 * @param props - Drawer state, tab menu props, and the Connections and Open Router Key callbacks.
 */
function MobileDrawer(props: MobileDrawerProps): React.JSX.Element {
  const settingsMenu = useSettingsMenu({
    onOpenConnections: props.onOpenConnections,
    onOpenOpenAiKey: props.onOpenOpenAiKey,
    onClose: props.onClose,
  });
  return (
    <Drawer title="Data Wizard" placement="left" open={props.open} onClose={props.onClose}>
      <Menu
        mode="inline"
        items={props.tabItems}
        selectedKeys={props.selectedKeys}
        onClick={props.onTabClick}
      />
      <Divider />
      <Menu mode="inline" {...settingsMenu} />
    </Drawer>
  );
}
