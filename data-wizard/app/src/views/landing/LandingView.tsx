/**
 * Landing page: the project's root README, rendered as a document. The README
 * is bundled at build time (and reloads with the dev server); its repository
 * links open the files on GitHub (`PUBLIC_REPOSITORY_URL`).
 */
import { useMemo } from "react";
import { Card } from "antd";
import readme from "../../../../../README.md" with { type: "text" };
import { MarkdownDocument } from "../../components/markdown-document/MarkdownDocument.tsx";
import { loadConfig } from "../../config.ts";

/** Renders the landing page. */
export function LandingView(): React.JSX.Element {
  const repositoryUrl = useMemo(() => loadConfig().repositoryUrl, []);
  return (
    <Card>
      <MarkdownDocument markdown={readme} linkBase={repositoryUrl} />
    </Card>
  );
}
