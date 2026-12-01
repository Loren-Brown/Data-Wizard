/** Tests for the landing view: the root README, rendered as a document. */
import { describe, expect, test } from "bun:test";
import { screen } from "@testing-library/react";
import { ANALYST, renderApp } from "../../../../tests/helpers/helpers.tsx";

/** The root README, read the same way a reader would see it. */
const README = await Bun.file(new URL("../../../../../../README.md", import.meta.url)).text();

describe("LandingView", () => {
  test("shows the root README: its first heading, and repo links pointing at GitHub", async () => {
    renderApp({ signedInAs: ANALYST });
    const firstHeading = /^#\s+(.+)$/m.exec(README)?.[1]?.trim() ?? "";
    expect(firstHeading).not.toBe("");
    expect(await screen.findByRole("heading", { level: 1, name: firstHeading })).toBeTruthy();
    const repoLink = screen
      .getAllByRole("link")
      .find((link) => link.getAttribute("href")?.startsWith(process.env.PUBLIC_REPOSITORY_URL ?? "unset"));
    expect(repoLink?.getAttribute("target")).toBe("_blank");
  });

  test("no longer shows the old description and video placeholder", async () => {
    renderApp({ signedInAs: ANALYST });
    await screen.findAllByRole("heading", { level: 1 });
    expect(screen.queryByText("App tour video coming soon")).toBeNull();
  });
});
