/** Header tab definitions shared by the desktop menu and the mobile drawer. */

/** One header tab. */
export interface NavTab {
  /** Route path, also used as the menu key. */
  path: string;
  label: string;
  /** Only shown when dev mode is on. */
  devOnly: boolean;
}

/** Tabs in display order. */
export const NAV_TABS: readonly NavTab[] = [
  { path: "/", label: "Home", devOnly: false },
  { path: "/explorer", label: "Explorer", devOnly: false },
  { path: "/status", label: "Status", devOnly: true },
];

/**
 * Returns the tabs visible for the current dev mode setting.
 * @param devMode - Whether dev mode is on.
 */
export function visibleTabs(devMode: boolean): NavTab[] {
  return NAV_TABS.filter((tab) => devMode || !tab.devOnly);
}

/**
 * Returns the key of the tab matching a pathname, for menu highlighting.
 * @param pathname - Current location pathname.
 */
export function activeTabKey(pathname: string): string {
  const match = NAV_TABS.find((tab) => tab.path !== "/" && pathname.startsWith(tab.path));
  return match?.path ?? "/";
}
