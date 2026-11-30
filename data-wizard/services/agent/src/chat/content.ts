/** Helpers that turn SDK item content (strings or content-part arrays) into plain text. */

/**
 * Joins the text of SDK content: a string, or an array of parts with `text`
 * (`input_text`, `output_text`, `text`). Other parts are skipped.
 * @param content - Message content or tool output.
 */
export function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => contentText(part)).join("");
  if (typeof content === "object" && content !== null) {
    const record = content as Record<string, unknown>;
    if (typeof record.text === "string") return record.text;
  }
  return "";
}
