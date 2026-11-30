# Layout

`AppLayout` is the shell around every signed-in page. `AppFooter` is the footer. `navigation.ts` defines the header tabs.

## Desktop (`md` breakpoint and wider)
- **Sticky header:** the app name, the tab menu (in a `nav` labelled "Main navigation"), and the user settings dropdown on the right.
- **Content:** the active child route. The layout is exactly one viewport tall (`100dvh`), and the content area scrolls on its own and is a flex column, so header and footer stay put and a view can fill the remaining height with `flex: 1` (the Explorer does).
- **Sticky footer:** the project name, version (from `package.json`) and GitHub link. It's compact (`4px 16px` padding, set with the Layout `footerPadding` token in `theme/theme.ts`, `FOOTER_PADDING`) to leave more room for views.

## Mobile (narrower than `md`)
- The tabs and settings are replaced by a hamburger button ("Open navigation").
- The button opens a left `Drawer` with the tabs, then the same settings items as the desktop dropdown.
- The drawer is only rendered in the mobile layout, so widening the window past `md` closes it.

```mermaid
flowchart LR
  bp{Grid.useBreakpoint md?} -- wider --> desktop[Header: tabs + UserSettingsMenu]
  bp -- narrower --> mobile[Header: hamburger] --> drawer[Drawer: tabs + settings]
```

## Tabs

| Tab | Path | Shown |
|---|---|---|
| Home | `/` | Always |
| Explorer | `/explorer` | Always |
| Status | `/status` | Dev mode only |

The highlighted tab comes from the current path (`activeTabKey`).

## Styling

There is no custom styling beyond sticky positioning, the viewport-height layout with a scrolling content area, and content padding, following Ant Design's "fixed header" example. Everything else uses toolkit defaults.

The header stays dark navy in both themes, so `AppLayout` wraps it in a nested `ConfigProvider` with `HEADER_THEME` (Ant Design's dark algorithm). Header text such as the "Data Wizard" label therefore always uses light text colors. The nested theme inherits everything else from the app theme.

The header's buttons (the user settings button and the mobile hamburger) are `ghost` buttons. `src/theme/theme.ts` sets the ghost button color tokens to Ant Design's `colorTextLightSolid` (white). Without that, the toolkit draws ghost buttons near-black in dark mode, which is unreadable on the navy header.

## Dependencies
- `antd` (`Layout`, `Menu`, `Drawer`, `Grid`, `Button`, `Typography`, `Flex`, `Divider`)
- `@ant-design/icons`
- `react-router`
