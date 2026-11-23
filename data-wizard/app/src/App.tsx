import { UserOutlined } from "@ant-design/icons";
import {
  Avatar,
  ConfigProvider,
  Dropdown,
  Flex,
  Layout,
  Menu,
  Spin,
  Switch,
  Typography,
  theme,
} from "antd";
import { useMemo, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { StatusPage } from "./pages/StatusPage";
import { WarehousePage } from "./pages/WarehousePage";
import { useSession } from "./session";

function UserMenu() {
  const { user, logout, setDarkMode, setDevMode } = useSession();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <Dropdown
      trigger={["click"]}
      open={open}
      onOpenChange={(next, info) => {
        if (info.source === "trigger") setOpen(next);
      }}
      menu={{
        items: [
          {
            key: "dark-mode",
            label: (
              <Flex justify="space-between" align="center" gap="middle">
                <span>Dark Mode</span>
                <Switch
                  size="small"
                  checked={Boolean(user?.darkMode)}
                  onChange={(checked) => void setDarkMode(checked)}
                />
              </Flex>
            ),
          },
          {
            key: "dev-mode",
            label: (
              <Flex justify="space-between" align="center" gap="middle">
                <span>Dev Mode</span>
                <Switch
                  size="small"
                  checked={Boolean(user?.devMode)}
                  onChange={(checked) => void setDevMode(checked)}
                />
              </Flex>
            ),
          },
          {
            key: "logout",
            label: "Logout",
            onClick: () => {
              logout();
              setOpen(false);
              void navigate("/login", { replace: true });
            },
          },
        ],
      }}
    >
      <span role="button" tabIndex={0} aria-label="User menu" style={{ cursor: "pointer", display: "inline-flex" }}>
        <Avatar icon={<UserOutlined />} />
      </span>
    </Dropdown>
  );
}

function AppShell() {
  const { pathname } = useLocation();
  const { token } = theme.useToken();
  const { user } = useSession();
  const navItems = useMemo(
    () => [
      { key: "/", label: <Link to="/">Home</Link> },
      { key: "/warehouse", label: <Link to="/warehouse">Warehouse Explorer</Link> },
      ...(user?.devMode ? [{ key: "/status", label: <Link to="/status">Status</Link> }] : []),
    ],
    [user?.devMode],
  );

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Layout.Header style={{ display: "flex", alignItems: "center", gap: token.paddingLG }}>
        <ConfigProvider
          theme={{ algorithm: theme.darkAlgorithm, components: { Typography: { titleMarginBottom: 0 } } }}
        >
          <Typography.Title level={4}>Data Wizard</Typography.Title>
        </ConfigProvider>
        <Menu
          theme="dark"
          mode="horizontal"
          selectedKeys={[pathname]}
          items={navItems}
          style={{ flex: 1, minWidth: 0 }}
        />
        <UserMenu />
      </Layout.Header>
      <Layout.Content style={{ padding: token.paddingLG }}>
        <Outlet />
      </Layout.Content>
    </Layout>
  );
}

function RequireAuth() {
  const { email, loading } = useSession();
  if (loading) {
    return (
      <Flex justify="center" align="center" style={{ minHeight: "100vh" }}>
        <Spin size="large" />
      </Flex>
    );
  }
  if (!email) return <Navigate to="/login" replace />;
  return <AppShell />;
}

function LoginRoute() {
  const { email, loading } = useSession();
  if (loading) {
    return (
      <Flex justify="center" align="center" style={{ minHeight: "100vh" }}>
        <Spin size="large" />
      </Flex>
    );
  }
  if (email) return <Navigate to="/" replace />;
  return <LoginPage />;
}

function StatusRoute() {
  const { user, loading } = useSession();
  if (loading) return <Spin />;
  if (!user?.devMode) return <Navigate to="/" replace />;
  return <StatusPage />;
}

export function AppRoutes() {
  const { user } = useSession();
  const darkMode = Boolean(user?.darkMode);

  return (
    <ConfigProvider theme={{ algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/warehouse" element={<WarehousePage />} />
          <Route path="/status" element={<StatusRoute />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </ConfigProvider>
  );
}
