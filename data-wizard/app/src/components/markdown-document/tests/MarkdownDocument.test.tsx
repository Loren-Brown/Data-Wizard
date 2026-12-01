/** Tests for the Markdown reader (landing page README). */
import { describe, expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import { MarkdownDocument, resolveLink } from "../MarkdownDocument.tsx";

const BASE = "https://github.com/owner/repo/blob/main";

const MARKDOWN = `# Project Summary

Some **bold** and *italic* text.

## Section
- First item
    - Nested item
- [x] Done task
- [ ] Open task

See [the spec](data-wizard/app/SPEC.md), [features](./FEATURES.md), [root](/README.md),
[the web](https://example.com/page), [a heading](#section), and [mail](mailto:a@b.c).

<script>alert("x")</script>
`;

describe("resolveLink", () => {
  test.each([
    ["data-wizard/app/SPEC.md", `${BASE}/data-wizard/app/SPEC.md`],
    ["./FEATURES.md", `${BASE}/FEATURES.md`],
    ["/README.md", `${BASE}/README.md`],
    ["AI%20Ussage/plans/x.md", `${BASE}/AI%20Ussage/plans/x.md`],
    ["https://example.com/page", "https://example.com/page"],
    ["#section", "#section"],
    ["mailto:a@b.c", "mailto:a@b.c"],
  ])("%s → %s", (href, expected) => {
    expect(resolveLink(href, `${BASE}/`)).toBe(expected);
  });
});

describe("MarkdownDocument", () => {
  test("renders headings, emphasis, nested lists, and task checkboxes inside antd Typography", () => {
    const { container } = render(<MarkdownDocument markdown={MARKDOWN} linkBase={BASE} />);
    expect(screen.getByRole("heading", { level: 1, name: "Project Summary" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Section" })).toBeTruthy();
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    expect(screen.getByText("italic").tagName).toBe("EM");
    expect(screen.getByText("Nested item").closest("ul")?.parentElement?.closest("li")).toBeTruthy();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([true, false]);
    expect(boxes.every((box) => (box as HTMLInputElement).disabled)).toBe(true);
    expect(container.querySelector(".ant-typography")).toBeTruthy();
  });

  test("repo links go to GitHub in a new tab; web links open in a new tab; anchors stay", () => {
    render(<MarkdownDocument markdown={MARKDOWN} linkBase={BASE} />);
    const spec = screen.getByRole("link", { name: "the spec" });
    expect(spec.getAttribute("href")).toBe(`${BASE}/data-wizard/app/SPEC.md`);
    expect(spec.getAttribute("target")).toBe("_blank");
    expect(spec.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByRole("link", { name: "features" }).getAttribute("href")).toBe(`${BASE}/FEATURES.md`);
    expect(screen.getByRole("link", { name: "the web" }).getAttribute("target")).toBe("_blank");
    const anchor = screen.getByRole("link", { name: "a heading" });
    expect(anchor.getAttribute("href")).toBe("#section");
    expect(anchor.getAttribute("target")).toBeNull();
  });

  test("raw HTML in the Markdown is shown as text, never run", () => {
    const { container } = render(<MarkdownDocument markdown={MARKDOWN} linkBase={BASE} />);
    expect(container.querySelector("script")).toBeNull();
    expect(within(container).getByText(/<script>alert/)).toBeTruthy();
  });
});
