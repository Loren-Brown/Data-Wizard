/**
 * Module type for Markdown files imported as text
 * (`import text from "./file.md" with { type: "text" }`); Bun's bundler
 * inlines the file's contents. Used for the landing page's README.
 */
declare module "*.md" {
  const text: string;
  export default text;
}
