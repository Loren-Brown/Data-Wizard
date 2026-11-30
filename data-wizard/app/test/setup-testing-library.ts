/**
 * Test preload: unmounts rendered trees, resets browser storage, and restores
 * the default desktop viewport after each test so tests stay isolated.
 */
import { afterEach } from "bun:test";
import { cleanup } from "@testing-library/react";

/** Default viewport used by every test unless it resizes the window. */
export const DESKTOP_VIEWPORT = { width: 1280, height: 800 } as const;

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.happyDOM.setViewport(DESKTOP_VIEWPORT);
});
