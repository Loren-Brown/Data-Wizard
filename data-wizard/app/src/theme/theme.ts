/**
 * Ant Design theme selection. Uses toolkit algorithms and tokens only; no
 * custom CSS.
 */
import { theme, type ThemeConfig } from "antd";

/**
 * Theme for the header, which is dark navy in both modes. Nested inside the
 * app theme, it switches only the algorithm, so header text uses dark-mode
 * (light) colors. Other settings such as motion and the ghost button tokens
 * are inherited from the outer theme.
 */
export const HEADER_THEME: ThemeConfig = { algorithm: theme.darkAlgorithm };

/** Compact footer padding (vertical, horizontal), replacing the toolkit's 24px 50px. */
export const FOOTER_PADDING = "4px 16px";

/** Options for {@link getThemeConfig}. */
export interface ThemeOptions {
  /** Enable Ant Design animations. Defaults to `true`. */
  motion?: boolean;
}

/**
 * Returns the Ant Design theme for the given mode.
 *
 * Ghost buttons are only used on the header, which stays dark navy in both
 * modes. Ant Design colors ghost buttons with `colorBgContainer`, which is
 * near-black in dark mode and unreadable on that header, so they use the
 * toolkit's light solid text color instead (white in both modes).
 *
 * The footer uses a compact padding (the toolkit default is 24px 50px) so
 * views get more vertical space.
 * @param darkMode - Whether dark mode is on.
 * @param options - Extra theme switches.
 */
export function getThemeConfig(darkMode: boolean, options: ThemeOptions = {}): ThemeConfig {
  const algorithm = darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm;
  const { colorTextLightSolid } = theme.getDesignToken({ algorithm });
  return {
    algorithm,
    token: { motion: options.motion ?? true },
    components: {
      Layout: { footerPadding: FOOTER_PADDING },
      Button: {
        defaultGhostColor: colorTextLightSolid,
        defaultGhostBorderColor: colorTextLightSolid,
      },
    },
  };
}
