/** Type for the happy-dom window API used by tests to resize the viewport. */
export {};

declare global {
  interface Window {
    happyDOM: {
      setViewport(viewport: { width: number; height: number }): void;
    };
  }
}
