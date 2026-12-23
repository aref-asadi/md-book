import JSZip from 'jszip';

export interface DocxImportStats {
  headings: number;
  paragraphs: number;
  tables: number;
  footnotes: number;
}

export interface DocxImportResult {
  markdown: string;
  stats: DocxImportStats;
}

function getAttr(el: Element | null | undefined, name: string): string | null {
  if (!el) return null;
  return el.getAttribute(`w:${name}`) ?? el.getAttribute(name);
}

function directChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      const el = node as Element;
      const ln = el.localName || el.nodeName.split(':').pop();
      if (ln === localName) out.push(el);
    }
  }
  return out;
}

function firstChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      const el = node as Element;
      const ln = el.localName || el.nodeName.split(':').pop();
      if (ln === localName) return el;
    }
  }
  return null;
}

function findAllByLocalName(root: Document | Element, localName: string): Element[] {
  const byNs = root.getElementsByTagNameNS('*', localName);
  if (byNs.length > 0) return Array.from(byNs);
  const byPrefixed = root.getElementsByTagName(`w:${localName}`);
  if (byPrefixed.length > 0) return Array.from(byPrefixed);
  return Array.from(root.getElementsByTagName(localName));
}

function buildHeadingStyleMap(stylesXml: string | undefined, parser: DOMParser): Map<string, number> {
  const map = new Map<string, number>();
  if (!stylesXml) return map;

  const doc = parser.parseFromString(stylesXml, 'application/xml');
  const styles = findAllByLocalName(doc, 'style');

  for (const st of styles) {
    const styleId = (getAttr(st, 'styleId') || '').trim();
    if (!styleId) continue;

    const nameEl = firstChildByLocalName(st, 'name');
    const nameVal = (getAttr(nameEl, 'val') || '').toLowerCase();
    const idLower = styleId.toLowerCase();

    const m = idLower.match(/^heading([1-6])$/) ?? nameVal.match(/^heading\s*([1-6])$/);
    if (m) {
      map.set(idLower, Math.min(4, Number(m[1])));
      continue;
    }

    const pPr = firstChildByLocalName(st, 'pPr');
    const outlineLvl = pPr ? firstChildByLocalName(pPr, 'outlineLvl') : null;
    const lvlRaw = getAttr(outlineLvl, 'val');
    if (lvlRaw !== null) {
      const lvlNum = Number(lvlRaw);
      if (Number.isFinite(lvlNum) && lvlNum >= 0 && lvlNum <= 3) {
        map.set(idLower, lvlNum + 1);
      }
    }
  }

  return map;
}

function extractInlineTextFromParagraph(
  p: Element,
  footnoteMap: Map<string, string>,
  usedFootnoteIds: Set<string>
): { text: string; hasExplicitPageBreak: boolean } {
  const parts: string[] = [];
  let hasExplicitPageBreak = false;

  const walkNode = (container: Element) => {
    for (let i = 0; i < container.childNodes.length; i++) {
      const node = container.childNodes[i];
      if (node.nodeType !== 1) continue;
      const el = node as Element;
      const ln = el.localName || el.nodeName.split(':').pop();

      if (ln === 'hyperlink') {
        walkNode(el);
        continue;
      }

      if (ln !== 'r') continue;

      const rPr = firstChildByLocalName(el, 'rPr');
      const bEl = rPr ? firstChildByLocalName(rPr, 'b') ?? firstChildByLocalName(rPr, 'bCs') : null;
      const iEl = rPr ? firstChildByLocalName(rPr, 'i') ?? firstChildByLocalName(rPr, 'iCs') : null;
      const isBold = Boolean(bEl && getAttr(bEl, 'val') !== '0' && getAttr(bEl, 'val') !== 'false');
      const isItalic = Boolean(iEl && getAttr(iEl, 'val') !== '0' && getAttr(iEl, 'val') !== 'false');

      let runText = '';
      for (let j = 0; j < el.childNodes.length; j++) {
        const child = el.childNodes[j];
        if (child.nodeType !== 1) continue;
        const cEl = child as Element;
        const cln = cEl.localName || cEl.nodeName.split(':').pop();

        if (cln === 't') {
          runText += cEl.textContent || '';
        } else if (cln === 'tab') {
          runText += ' ';
        } else if (cln === 'br') {
          if (getAttr(cEl, 'type') === 'page') {
            hasExplicitPageBreak = true;
          } else {
            runText += '  \n';
          }
        } else if (cln === 'footnoteReference') {
          const fnId = getAttr(cEl, 'id');
          if (fnId && footnoteMap.has(fnId)) {
            usedFootnoteIds.add(fnId);
            runText += `[^fn${fnId}]`;
          }
        }
      }

      if (!runText) continue;

      // Wrap only non-whitespace content in Markdown emphasis markers
      const trimmed = runText.trim();
      if (!trimmed) {
        parts.push(runText);
      } else {
        const leading = runText.slice(0, runText.indexOf(trimmed));
        const trailing = runText.slice(runText.indexOf(trimmed) + trimmed.length);
        let formatted = trimmed;
        if (isBold && isItalic) formatted = `***${formatted}***`;
        else if (isBold) formatted = `**${formatted}**`;
        else if (isItalic) formatted = `*${formatted}*`;
        parts.push(`${leading}${formatted}${trailing}`);
      }
    }
  };

  walkNode(p);

  const joined = parts
    .join('')
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/\*\s*\*/g, '')
    .trim();

  return { text: joined, hasExplicitPageBreak };
}

function parseFootnotesXml(footnotesXml: string | undefined, parser: DOMParser): Map<string, string> {
  const map = new Map<string, string>();
  if (!footnotesXml) return map;

  const doc = parser.parseFromString(footnotesXml, 'application/xml');
  const fnEls = findAllByLocalName(doc, 'footnote');

  for (const fn of fnEls) {
    const id = getAttr(fn, 'id');
    const type = getAttr(fn, 'type');
    if (!id || type === 'separator' || type === 'continuationSeparator') continue;
    const numId = Number(id);
    if (Number.isFinite(numId) && numId <= 0) continue;

    const paras = directChildrenByLocalName(fn, 'p')
      .map((p) => {
        const texts = findAllByLocalName(p, 't').map((t) => t.textContent || '');
        return texts.join('').trim();
      })
      .filter(Boolean);

    if (paras.length > 0) {
      map.set(id, paras.join('\n\n    '));
    }
  }

  return map;
}

function convertTableToMarkdown(
  tbl: Element,
  footnoteMap: Map<string, string>,
  usedFootnoteIds: Set<string>
): string {
  const rows = directChildrenByLocalName(tbl, 'tr');
  if (rows.length === 0) return '';

  const matrix: string[][] = [];
  for (const tr of rows) {
    const cells = directChildrenByLocalName(tr, 'tc');
    const rowValues = cells.map((tc) => {
      const paras = directChildrenByLocalName(tc, 'p')
        .map((p) => extractInlineTextFromParagraph(p, footnoteMap, usedFootnoteIds).text)
        .filter(Boolean);
      return paras.join(' ').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
    });
    if (rowValues.length > 0) matrix.push(rowValues);
  }

  if (matrix.length === 0) return '';
  const colCount = Math.max(...matrix.map((r) => r.length));
  const normalizeRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  const lines: string[] = [
    normalizeRow(matrix[0]),
    `| ${Array(colCount).fill('---').join(' | ')} |`,
    ...matrix.slice(1).map(normalizeRow),
  ];

  return lines.join('\n');
}

/**
 * Client-side `.docx` to Markdown importer (zero external dependencies).
 * Converts headings, bold/italic runs, bullet lists, blockquotes, GFM tables,
 * explicit page breaks, and multi-paragraph footnotes into clean Markdown.
 */
export async function importDocxToMarkdown(file: File): Promise<DocxImportResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  const documentXml = await zip.file('word/document.xml')?.async('string');
  if (!documentXml) {
    throw new Error('فایل Word معتبر نیست: word/document.xml پیدا نشد.');
  }

  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  const footnotesXml = await zip.file('word/footnotes.xml')?.async('string');

  const headingStyleMap = buildHeadingStyleMap(stylesXml, parser);
  const footnoteMap = parseFootnotesXml(footnotesXml, parser);
  const usedFootnoteIds = new Set<string>();

  const docDom = parser.parseFromString(documentXml, 'application/xml');
  const bodyEl = findAllByLocalName(docDom, 'body')[0];
  if (!bodyEl) {
    throw new Error('ساختار بدنه فایل Word قابل خواندن نیست.');
  }

  const blocks: string[] = [];
  const stats: DocxImportStats = {
    headings: 0,
    paragraphs: 0,
    tables: 0,
    footnotes: 0,
  };

  for (let i = 0; i < bodyEl.childNodes.length; i++) {
    const node = bodyEl.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const ln = el.localName || el.nodeName.split(':').pop();

    if (ln === 'tbl') {
      const mdTable = convertTableToMarkdown(el, footnoteMap, usedFootnoteIds);
      if (mdTable) {
        blocks.push(mdTable);
        stats.tables += 1;
      }
      continue;
    }

    if (ln !== 'p') continue;

    const pPr = firstChildByLocalName(el, 'pPr');
    const pStyleEl = pPr ? firstChildByLocalName(pPr, 'pStyle') : null;
    const styleId = (getAttr(pStyleEl, 'val') || '').toLowerCase();
    const hasPageBreakBefore = Boolean(
      pPr && firstChildByLocalName(pPr, 'pageBreakBefore')
    );

    const { text, hasExplicitPageBreak } = extractInlineTextFromParagraph(
      el,
      footnoteMap,
      usedFootnoteIds
    );

    if (hasPageBreakBefore && blocks.length > 0) {
      blocks.push('<!-- pagebreak -->');
    }

    if (!text) {
      if (hasExplicitPageBreak && blocks.length > 0) {
        blocks.push('<!-- pagebreak -->');
      }
      continue;
    }

    // Determine heading level
    let headingLevel: number | undefined = headingStyleMap.get(styleId);
    if (!headingLevel) {
      const directMatch = styleId.match(/^heading([1-6])$/);
      if (directMatch) {
        headingLevel = Math.min(4, Number(directMatch[1]));
      } else if (styleId === 'title') {
        headingLevel = 1;
      } else if (pPr) {
        const outlineEl = firstChildByLocalName(pPr, 'outlineLvl');
        const lvlRaw = getAttr(outlineEl, 'val');
        if (lvlRaw !== null) {
          const n = Number(lvlRaw);
          if (Number.isFinite(n) && n >= 0 && n <= 3) headingLevel = n + 1;
        }
      }
    }

    if (headingLevel) {
      // Strip redundant bold wrappers around headings
      const cleanHeading = text.replace(/^\*\*(.+)\*\*$/, '$1').trim();
      blocks.push(`${'#'.repeat(headingLevel)} ${cleanHeading}`);
      stats.headings += 1;
    } else if (pPr && firstChildByLocalName(pPr, 'numPr')) {
      blocks.push(`- ${text}`);
      stats.paragraphs += 1;
    } else if (/quote/.test(styleId)) {
      blocks.push(`> ${text}`);
      stats.paragraphs += 1;
    } else {
      blocks.push(text);
      stats.paragraphs += 1;
    }

    if (hasExplicitPageBreak) {
      blocks.push('<!-- pagebreak -->');
    }
  }

  // Append referenced footnotes at the end of the manuscript
  if (usedFootnoteIds.size > 0) {
    const fnDefs: string[] = [];
    for (const fnId of usedFootnoteIds) {
      const body = footnoteMap.get(fnId);
      if (body) {
        fnDefs.push(`[^fn${fnId}]: ${body}`);
        stats.footnotes += 1;
      }
    }
    if (fnDefs.length > 0) {
      blocks.push(fnDefs.join('\n\n'));
    }
  }

  return {
    markdown: blocks.join('\n\n') + '\n',
    stats,
  };
}
