import type { BookStyleConfig } from '../types/book';
import { formatNumber } from './orthography';

export interface ParsedFootnote {
  id: number;
  paragraphs: string[];
}

/**
 * Extracts standard and multi-paragraph Markdown footnotes:
 * ```markdown
 * [^1]: First paragraph of the footnote.
 *     Continuation of first paragraph.
 *
 *     Second paragraph of the same footnote (indented by 2+ spaces or tab).
 * ```
 */
export function extractMultiParagraphFootnotes(markdown: string): {
  bodyMarkdown: string;
  footnotesByLabel: Map<string, ParsedFootnote>;
} {
  const footnotesByLabel = new Map<string, ParsedFootnote>();
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const outputLines: string[] = [];
  let counter = 1;
  let i = 0;

  while (i < lines.length) {
    const defMatch = lines[i].match(/^\[\^([^\]]+)\]:\s*(.*)$/);
    if (!defMatch) {
      outputLines.push(lines[i]);
      i += 1;
      continue;
    }

    const cleanLabel = defMatch[1].trim();
    const paragraphs: string[] = [];
    let currentPara = defMatch[2].trim();
    i += 1;

    while (i < lines.length) {
      const line = lines[i];
      if (/^(?: {2,}|\t)/.test(line)) {
        const stripped = line.replace(/^(?: {2,4}|\t)/, '').trim();
        if (stripped) {
          currentPara = currentPara ? `${currentPara} ${stripped}` : stripped;
        }
        i += 1;
        continue;
      }

      if (line.trim() === '') {
        let lookahead = i + 1;
        while (lookahead < lines.length && lines[lookahead].trim() === '') {
          lookahead += 1;
        }
        if (lookahead < lines.length && /^(?: {2,}|\t)/.test(lines[lookahead])) {
          if (currentPara) {
            paragraphs.push(currentPara);
            currentPara = '';
          }
          i = lookahead;
          continue;
        }
      }

      break;
    }

    if (currentPara) {
      paragraphs.push(currentPara);
    }

    if (!footnotesByLabel.has(cleanLabel)) {
      footnotesByLabel.set(cleanLabel, {
        id: counter++,
        paragraphs: paragraphs.length > 0 ? paragraphs : [''],
      });
    }
  }

  return {
    bodyMarkdown: outputLines.join('\n'),
    footnotesByLabel,
  };
}

export interface TableCaptionMeta {
  title: string;
  labelId?: string;
  ltr?: boolean;
  compact?: boolean;
}

export interface CrossRefResult {
  markdown: string;
  tableCaptionsById: Map<string, TableCaptionMeta>;
  tableNotesById: Map<string, string>;
}

/**
 * Parses:
 * - Table captions (`Table: ... {#tbl:id ltr compact}` or `جدول: ... {#tbl:id ltr compact}`)
 * - Table footnotes right below a table (`پانویس جدول: ...` or `Table note: ...`)
 * - Figure IDs (`![عنوان شکل {#fig:id}](path)`)
 * - Chart IDs & prefixes (`![نمودار: عنوان {#cht:id}](path)` or `![عنوان {#chart:id}](path)`)
 *
 * Resolves all cross-references `[@tbl:id]`, `[@fig:id]`, `[@cht:id]`, `[@chart:id]`
 * to localized numbered labels (e.g. `جدول ۱-۱`, `شکل ۴-۱`, `نمودار ۱-۱`).
 *
 * Must run BEFORE `processCitationsInMarkdown` so cross-refs are not treated as missing BibTeX keys.
 */
export function resolveTableCaptionsAndCrossRefs(
  markdown: string,
  style: BookStyleConfig
): CrossRefResult {
  const tableCaptionsById = new Map<string, TableCaptionMeta>();
  const tableNotesById = new Map<string, string>();
  const refLabelMap = new Map<string, string>();
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const outLines: string[] = [];

  let chapterCount = 0;
  let tableCount = 0;
  let chapterTableCount = 0;
  let figureCount = 0;
  let chapterFigureCount = 0;
  let chartCount = 0;
  let chapterChartCount = 0;
  let captionSeq = 0;
  let noteSeq = 0;
  let inCodeFence = false;
  let pendingTableCaptionToken: string | null = null;
  let pendingTableCaptionLabelId: string | undefined;

  const formatNum = (globalCount: number, chapterLocalCount: number): string => {
    if (style.editorial.chapterPrefixedCaptions && chapterCount > 0) {
      return `${formatNumber(chapterCount, style.numerals)}-${formatNumber(chapterLocalCount, style.numerals)}`;
    }
    return formatNumber(globalCount, style.numerals);
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      outLines.push(line);
      i += 1;
      continue;
    }

    if (inCodeFence) {
      outLines.push(line);
      i += 1;
      continue;
    }

    // Track H1 chapters for chapter-prefixed numbering
    if (/^#\s+/.test(line)) {
      chapterCount += 1;
      chapterTableCount = 0;
      chapterFigureCount = 0;
      chapterChartCount = 0;
      outLines.push(line);
      i += 1;
      continue;
    }

    // Detect table-specific footnote immediately beneath a table: `پانویس جدول: ...` or `Table note: ...`
    const tblNoteMatch = line.match(/^(?:پانویس جدول|توضیح جدول|Table note|Note)\s*[:：]\s*(.+)$/i);
    if (tblNoteMatch) {
      let prevIdx = outLines.length - 1;
      while (prevIdx >= 0 && outLines[prevIdx].trim() === '') prevIdx -= 1;
      const isAfterTableOrNote =
        prevIdx >= 0 &&
        (/^\|.+\|/.test(outLines[prevIdx].trim()) ||
          /<!--\s*MDBOOK_TNOTE_\d+\s*-->/.test(outLines[prevIdx].trim()));
      if (isAfterTableOrNote) {
        const noteId = `MDBOOK_TNOTE_${++noteSeq}`;
        tableNotesById.set(noteId, tblNoteMatch[1].trim());
        outLines.push(`<!-- ${noteId} -->`);
        i += 1;
        continue;
      }
    }

    // Detect explicit Table caption line: `Table: ... {#tbl:id ltr compact}` or `جدول: ... {#tbl:id}`
    const tblCapMatch = line.match(/^(?:Table|جدول)\s*[:：]\s*(.+)$/i);
    if (tblCapMatch) {
      let rawTitle = tblCapMatch[1].trim();
      let labelId: string | undefined;
      let ltr = false;
      let compact = false;

      const attrBlockMatch = rawTitle.match(/\{([^}]+)\}\s*$/);
      if (attrBlockMatch) {
        const attrs = attrBlockMatch[1].trim().split(/\s+/);
        let recognized = false;
        for (const attr of attrs) {
          if (/^#(tbl:[a-zA-Z0-9_:-]+)$/.test(attr)) {
            labelId = attr.slice(1);
            recognized = true;
          } else if (attr.toLowerCase() === 'ltr') {
            ltr = true;
            recognized = true;
          } else if (attr.toLowerCase() === 'compact') {
            compact = true;
            recognized = true;
          }
        }
        if (recognized) {
          rawTitle = rawTitle.slice(0, attrBlockMatch.index).trim();
        }
      }

      const tokenId = `MDBOOK_TCAP_${++captionSeq}`;
      tableCaptionsById.set(tokenId, { title: rawTitle, labelId, ltr, compact });

      let prevIdx = outLines.length - 1;
      while (prevIdx >= 0 && outLines[prevIdx].trim() === '') prevIdx -= 1;
      const isAfterTable = prevIdx >= 0 && /^\|.+\|/.test(outLines[prevIdx].trim());

      if (isAfterTable) {
        let tableStart = prevIdx;
        while (tableStart > 0 && /^\|.+\|/.test(outLines[tableStart - 1].trim())) {
          tableStart -= 1;
        }
        outLines.splice(tableStart, 0, `<!-- ${tokenId} -->`);
        if (labelId) {
          const numStr = formatNum(tableCount, chapterTableCount);
          const prefix = style.language === 'fa' ? 'جدول' : 'Table';
          refLabelMap.set(labelId, `${prefix} ${numStr}`);
        }
      } else {
        pendingTableCaptionToken = tokenId;
        pendingTableCaptionLabelId = labelId;
        outLines.push(`<!-- ${tokenId} -->`);
      }

      i += 1;
      continue;
    }

    // Detect start of a GFM table (row followed by separator row `|---|`)
    if (
      /^\|.+\|/.test(line.trim()) &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|/.test(lines[i + 1].trim())
    ) {
      tableCount += 1;
      chapterTableCount += 1;
      if (pendingTableCaptionLabelId) {
        const numStr = formatNum(tableCount, chapterTableCount);
        const prefix = style.language === 'fa' ? 'جدول' : 'Table';
        refLabelMap.set(pendingTableCaptionLabelId, `${prefix} ${numStr}`);
      }
      pendingTableCaptionToken = null;
      pendingTableCaptionLabelId = undefined;
      outLines.push(line);
      i += 1;
      continue;
    }

    if (pendingTableCaptionToken && line.trim() !== '') {
      pendingTableCaptionToken = null;
      pendingTableCaptionLabelId = undefined;
    }

    // Detect standalone image (Figure or Chart) with optional `{#fig:id}` / `{#cht:id}` / `{#chart:id}`
    const imgMatch = line.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      let alt = imgMatch[1];
      const src = imgMatch[2];
      const chartIdMatch = alt.match(/\s*\{#((?:cht|chart):[a-zA-Z0-9_:-]+)\}\s*$/);
      const figIdMatch = alt.match(/\s*\{#(fig:[a-zA-Z0-9_:-]+)\}\s*$/);
      const isExplicitChart = Boolean(chartIdMatch) || /^(?:نمودار|Chart)\s*[:：]/i.test(alt.trim());

      if (isExplicitChart) {
        chartCount += 1;
        chapterChartCount += 1;
        if (chartIdMatch) {
          const chartId = chartIdMatch[1];
          alt = alt.slice(0, chartIdMatch.index).trim();
          const numStr = formatNum(chartCount, chapterChartCount);
          const prefix = style.language === 'fa' ? 'نمودار' : 'Chart';
          refLabelMap.set(chartId, `${prefix} ${numStr}`);
        }
        if (!/^(?:نمودار|Chart)\s*[:：]/i.test(alt)) {
          alt = `${style.language === 'fa' ? 'نمودار' : 'Chart'}: ${alt}`;
        }
        outLines.push(`![${alt}](${src})`);
        i += 1;
        continue;
      }

      figureCount += 1;
      chapterFigureCount += 1;
      if (figIdMatch) {
        const figId = figIdMatch[1];
        alt = alt.slice(0, figIdMatch.index).trim();
        const numStr = formatNum(figureCount, chapterFigureCount);
        const prefix = style.language === 'fa' ? 'شکل' : 'Figure';
        refLabelMap.set(figId, `${prefix} ${numStr}`);
        outLines.push(`![${alt}](${src})`);
        i += 1;
        continue;
      }
    }

    outLines.push(line);
    i += 1;
  }

  let resolved = outLines.join('\n');

  if (refLabelMap.size > 0) {
    resolved = resolved.replace(
      /\[@((?:tbl|fig|cht|chart):[a-zA-Z0-9_:-]+)\]/g,
      (full, refKey: string) => refLabelMap.get(refKey) ?? full
    );
  }

  return {
    markdown: resolved,
    tableCaptionsById,
    tableNotesById,
  };
}
