import katex from 'katex';

/**
 * Renders LaTeX math expressions inside HTML for the live preview.
 * Supports display blocks `$$...$$` and inline `$...$`.
 */
export function renderMathInHtml(html: string): string {
  // Display math $$...$$
  let out = html.replace(/\$\$([\s\S]+?)\$\$/g, (_match, expr: string) => {
    try {
      const rendered = katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      });
      return `<div class="math-display" dir="ltr">${rendered}</div>`;
    } catch {
      return `<pre class="math-fallback">${expr}</pre>`;
    }
  });

  // Inline math $...$ (avoid matching currency like $50 by requiring non-space boundaries)
  out = out.replace(/(?<!\$)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\$)/g, (_match, expr: string) => {
    try {
      const rendered = katex.renderToString(expr.trim(), {
        displayMode: false,
        throwOnError: false,
      });
      return `<span class="math-inline" dir="ltr">${rendered}</span>`;
    } catch {
      return `<code>${expr}</code>`;
    }
  });

  return out;
}

/**
 * Extracts YAML frontmatter key/value pairs from the top of a Markdown file
 * so Cover metadata and Frontmatter stay in sync.
 */
export interface FrontmatterData {
  title?: string;
  subtitle?: string;
  author?: string;
  publisher?: string;
  year?: string;
  preset?: string;
}

export function parseFrontmatter(markdown: string): FrontmatterData | null {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;

  const data: FrontmatterData = {};
  const lines = match[1].split(/\r?\n/);
  for (const line of lines) {
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
    if (!kv) continue;
    const key = kv[1].trim();
    const value = kv[2].trim().replace(/^["']|["']$/g, '');
    if (
      key === 'title' ||
      key === 'subtitle' ||
      key === 'author' ||
      key === 'publisher' ||
      key === 'year' ||
      key === 'preset'
    ) {
      data[key] = value;
    }
  }
  return data;
}
