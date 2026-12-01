/**
 * Renders a Markdown document (GitHub-flavoured: headings, emphasis, nested
 * lists, task checkboxes, links) inside antd `Typography`, which styles the
 * generated headings, paragraphs, and lists. Parsing is done by `marked`.
 *
 * Links: repository-relative links (`data-wizard/app/SPEC.md`, `./x.md`,
 * `/x.md`) are pointed at `linkBase` (the repository on GitHub); they and
 * other web links open in a new tab. `#anchors` and `mailto:` links stay as
 * they are. Raw HTML in the Markdown is shown as text, never inserted.
 */
import { useMemo } from "react";
import { Typography } from "antd";
import { Marked, type Tokens } from "marked";

/**
 * Escapes text for an HTML attribute or text node.
 * @param text - Raw text.
 */
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * Resolves a link from the document: repository paths become `linkBase`
 * URLs; URLs with a scheme (`https:`, `mailto:`) and `#anchors` are kept.
 * @param href - The link as written.
 * @param linkBase - Base for repository paths, e.g. `https://github.com/o/r/blob/main`.
 */
export function resolveLink(href: string, linkBase: string): string {
  if (href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
  const path = href.replace(/^\.\//, "").replace(/^\/+/, "");
  return `${linkBase.replace(/\/+$/, "")}/${path}`;
}

/**
 * Builds a Markdown parser that rewrites links and escapes raw HTML.
 * @param linkBase - Base for repository paths.
 */
function createParser(linkBase: string): Marked {
  return new Marked({
    gfm: true,
    async: false,
    renderer: {
      link(token: Tokens.Link) {
        const href = resolveLink(token.href, linkBase);
        const opensTab = !href.startsWith("#") && !href.startsWith("mailto:");
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : "";
        const target = opensTab ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${escapeHtml(href)}"${title}${target}>${this.parser.parseInline(token.tokens)}</a>`;
      },
      // Raw HTML is shown as text: the reader never inserts markup it didn't generate.
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return escapeHtml(text);
      },
    },
  });
}

/** Props for {@link MarkdownDocument}. */
export interface MarkdownDocumentProps {
  /** The Markdown text. */
  markdown: string;
  /** Base URL that repository-relative links point to. */
  linkBase: string;
}

/**
 * Renders Markdown as a document.
 * @param props - The Markdown and the link base.
 */
export function MarkdownDocument({ markdown, linkBase }: MarkdownDocumentProps): React.JSX.Element {
  const html = useMemo(() => createParser(linkBase).parse(markdown, { async: false }), [markdown, linkBase]);
  return (
    <Typography>
      {/* marked's output, with links rewritten and raw HTML escaped (see createParser). */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </Typography>
  );
}
