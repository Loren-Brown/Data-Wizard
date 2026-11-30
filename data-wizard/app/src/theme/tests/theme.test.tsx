/** Tests for theme selection (plan case 27). */
import { describe, expect, test } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import { ConfigProvider, theme } from "antd";
import { FOOTER_PADDING, getThemeConfig, HEADER_THEME } from "../theme.ts";
import { createMockUserClient } from "../../services/user/mock-user-client.ts";
import { ANALYST, renderWithProviders } from "../../../tests/helpers/helpers.tsx";

/** Prints the active container background token so tests can read it. */
function TokenProbe(): React.JSX.Element {
  const { token } = theme.useToken();
  return <div data-testid="token">{token.colorBgContainer}</div>;
}

describe("theme", () => {
  test("27. getThemeConfig picks the dark or default algorithm", () => {
    expect(getThemeConfig(true).algorithm).toBe(theme.darkAlgorithm);
    expect(getThemeConfig(false).algorithm).toBe(theme.defaultAlgorithm);
  });

  test.each([true, false])(
    "ghost buttons stay light on the dark header (dark mode %p)",
    (darkMode) => {
      const config = getThemeConfig(darkMode);
      const { colorTextLightSolid } = theme.getDesignToken(config);
      const button = config.components?.Button;
      expect(button?.defaultGhostColor).toBe(colorTextLightSolid);
      expect(button?.defaultGhostBorderColor).toBe(colorTextLightSolid);
      expect(colorTextLightSolid.toLowerCase()).toBe("#fff");
    },
  );

  test("header theme uses dark-mode (light) text even when the app is in light mode", () => {
    /** Prints the text color token inside the header theme. */
    function HeaderProbe(): React.JSX.Element {
      const { token } = theme.useToken();
      return <div data-testid="header-token">{token.colorText}</div>;
    }
    render(
      <ConfigProvider theme={getThemeConfig(false)}>
        <ConfigProvider theme={HEADER_THEME}>
          <HeaderProbe />
        </ConfigProvider>
      </ConfigProvider>,
    );
    const darkText = theme.getDesignToken({ algorithm: theme.darkAlgorithm }).colorText;
    expect(screen.getByTestId("header-token").textContent).toBe(darkText);
  });

  test("the footer uses compact padding in both modes", () => {
    expect(FOOTER_PADDING).toBe("4px 16px");
    for (const dark of [false, true]) {
      expect(getThemeConfig(dark).components?.Layout?.footerPadding).toBe(FOOTER_PADDING);
    }
  });

  test("motion is on by default and can be turned off", () => {
    expect(getThemeConfig(false).token?.motion).toBe(true);
    expect(getThemeConfig(false, { motion: false }).token?.motion).toBe(false);
  });

  test("27. dark mode reaches ConfigProvider for a signed-in user", async () => {
    const client = createMockUserClient();
    await client.updatePreferences(ANALYST.userId, { darkMode: true });
    renderWithProviders(<TokenProbe />, { signedInAs: ANALYST, client });
    const darkBg = theme.getDesignToken({ algorithm: theme.darkAlgorithm }).colorBgContainer;
    await waitFor(() => {
      expect(screen.getByTestId("token").textContent).toBe(darkBg);
    });
  });

  test("27. light mode is used when signed out", () => {
    renderWithProviders(<TokenProbe />);
    const lightBg = theme.getDesignToken().colorBgContainer;
    expect(screen.getByTestId("token").textContent).toBe(lightBg);
  });
});
