/** Tests for the landing view (plan case 26). */
import { describe, expect, test } from "bun:test";
import { screen } from "@testing-library/react";
import { ANALYST, renderApp } from "../../../../tests/helpers/helpers.tsx";

describe("LandingView", () => {
  test("26. renders the project description and the video placeholder", async () => {
    renderApp({ signedInAs: ANALYST });
    expect(await screen.findByRole("heading", { name: "Data Wizard" })).toBeTruthy();
    expect(screen.getByText(/no-code agentic web application/i)).toBeTruthy();
    expect(screen.getByText("App tour video coming soon")).toBeTruthy();
  });
});
