export interface EditorialBlockReplacement {
  kind: 'part' | 'epigraph' | 'summary';
  title?: string;
  body: string;
}

/**
 * Extracts `:::part`, `:::epigraph`, and `:::summary` fenced container blocks from Markdown
 * and replaces them with unique HTML comment placeholders so MarkdownIt doesn't mangle them.
 * Used uniformly by DOCX compiler, PDF exporter, and live BookPreview.
 */
export function extractEditorialBlocks(markdown: string): {
  markdownWithTokens: string;
  blocks: Map<string, EditorialBlockReplacement>;
} {
  const blocks = new Map<string, EditorialBlockReplacement>();
  let idx = 0;

  const containerRegex = /^:::(part|epigraph|summary)(?:[ \t]+([^\r\n]*))?\r?\n([\s\S]*?)^:::[ \t]*$/gm;

  const markdownWithTokens = markdown.replace(
    containerRegex,
    (_full, rawKind: string, rawTitle: string | undefined, rawBody: string) => {
      const id = `MDBOOK_BLOCK_${++idx}`;
      const kind = rawKind as EditorialBlockReplacement['kind'];
      blocks.set(id, {
        kind,
        title: rawTitle?.trim() || undefined,
        body: rawBody.trim(),
      });
      return `\n<!-- ${id} -->\n`;
    }
  );

  return { markdownWithTokens, blocks };
}

/**
 * Parses abbreviation lines (`SYMBOL | Description`) into structured rows.
 */
export function parseAbbreviations(raw?: string): Array<{ symbol: string; meaning: string }> {
  if (!raw?.trim()) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const sepIdx = line.indexOf('|');
      if (sepIdx !== -1) {
        return {
          symbol: line.slice(0, sepIdx).trim(),
          meaning: line.slice(sepIdx + 1).trim(),
        };
      }
      const colonIdx = line.indexOf(':');
      if (colonIdx !== -1) {
        return {
          symbol: line.slice(0, colonIdx).trim(),
          meaning: line.slice(colonIdx + 1).trim(),
        };
      }
      return { symbol: line, meaning: '' };
    })
    .filter((row) => row.symbol.length > 0);
}
