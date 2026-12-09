// Remove Markdown formatting from AI output so it reads cleanly
// in the app and in PDFs (no **, ##, backticks or * bullets).
export function plainText(value = "") {
  return String(value)
    .replace(/\r\n/g, "\n")
    // Code fences and inline code.
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/`([^`]+)`/g, "$1")
    // Headings: "## Title" -> "Title".
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    // Bold and italics: **x**, __x__, *x*, _x_.
    .replace(/\*\*(.+?)\*\*/gs, "$1")
    .replace(/__(.+?)__/gs, "$1")
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1$2")
    .replace(/(^|[^_\w])_(?!\s)([^_\n]+?)_(?!\w)/g, "$1$2")
    // Bullets: "* item" or "- item" -> "• item".
    .replace(/^([ \t]*)[*+-][ \t]+/gm, "$1• ")
    // Horizontal rules and table separator rows.
    .replace(/^[ \t]*([-*_][ \t]*){3,}$/gm, "")
    .replace(/^[ \t]*\|?([ \t]*:?-{3,}:?[ \t]*\|)+[ \t]*:?-*:?[ \t]*$\n?/gm, "")
    // Table pipes: "| a | b |" -> "a  b".
    .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_, row) =>
      row.split("|").map((cell) => cell.trim()).join("   "))
    // Any stray double asterisks left over.
    .replace(/\*\*/g, "")
    // At most one blank line in a row.
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
