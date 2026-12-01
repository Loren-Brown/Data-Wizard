# Markdown Reader

`MarkdownDocument` renders a Markdown document. The landing page uses it to show the project's root `README.md`.

```mermaid
flowchart LR
  md["Markdown text<br/>(README.md, bundled as text)"] --> marked["marked (GFM)<br/>links rewritten, raw HTML escaped"]
  marked --> html["HTML"] --> typo["antd Typography<br/>(styles headings, lists, links)"]
```

## Usage

```tsx
<MarkdownDocument markdown={readme} linkBase="https://github.com/owner/repo/blob/main" />
```

| Prop | Meaning |
|---|---|
| `markdown` | The Markdown text |
| `linkBase` | Base URL that repository-relative links point to |

## Behaviour
- **Markdown:** GitHub-flavoured Markdown (headings, bold and italic, nested lists, task checkboxes, links, code, tables), parsed by `marked`. It renders inside antd `Typography`, which styles the generated elements, so it follows the app theme, including dark mode.
- **Links** (`resolveLink`):
  - repository paths (`data-wizard/app/SPEC.md`, `./FEATURES.md`, `/README.md`) become `linkBase/<path>`;
  - those, and other web links, open in a new tab (`target="_blank"`, `rel="noopener noreferrer"`);
  - `#anchors` and `mailto:` links are kept as they are.
- **Raw HTML** in the Markdown is shown as text, never inserted, so a stray `<script>` can't run. The only markup in the page is what `marked` generates from Markdown.

## Tests
`tests/MarkdownDocument.test.tsx`: headings, emphasis, nested lists, task checkboxes (shown and disabled), every link case, and raw HTML shown as text.

## Dependencies
- `marked` 18.2.1 (approved; see [/DEPENDENCIES.md](../../../../../DEPENDENCIES.md))
- `antd` (`Typography`)
