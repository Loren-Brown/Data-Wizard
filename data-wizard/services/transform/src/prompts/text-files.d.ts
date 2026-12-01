/**
 * Module types for the prompt text files, imported with Bun's text loader
 * (`import text from "./file.md" with { type: "text" }`). JSON files use the
 * normal JSON import; Bun's own types already declare *.yaml (as `any`). (Not named templates.d.ts: TypeScript ignores a .d.ts
 * file that shares its name with a .ts file.)
 */
declare module "*.md" {
  const text: string;
  export default text;
}

declare module "*.sql" {
  const text: string;
  export default text;
}
