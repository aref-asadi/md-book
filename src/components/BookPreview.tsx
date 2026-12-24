import React, { useEffect, useMemo, useState } from 'react';
import MarkdownIt from 'markdown-it';
import footnotePlugin from 'markdown-it-footnote';
import type { BookProject } from '../types/book';
import type { MediaAsset } from '../storage/db';
import { getMediaObjectUrl } from '../services/mediaVault';
import { formatBibliographyEntry, isLatinBibEntry, processCitationsInMarkdown } from '../engine/citations';
import { formatNumber, normalizeTextSegment } from '../engine/orthography';
import { renderMathInHtml } from '../engine/mathAndFrontmatter';
import { extractEditorialBlocks, parseAbbreviations } from '../engine/editorialBlocks';
import { resolveTableCaptionsAndCrossRefs } from '../engine/crossRefs';
import { parseMarkdownDocument } from '../engine/markdownDocumentParser';

interface BookPreviewProps {
  project: BookProject;
  includeToc: boolean;
  mediaAssets: MediaAsset[];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const BookPreview: React.FC<BookPreviewProps> = ({ project, includeToc, mediaAssets }) => {
  const { style } = project;
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    (async () => {
      const map: Record<string, string> = {};
      for (const m of mediaAssets) {
        const url = await getMediaObjectUrl(m.path);
        if (url) map[m.path] = url;
      }
      if (active) setResolvedUrls(map);
    })();
    return () => {
      active = false;
    };
  }, [mediaAssets]);

  const parsedDoc = useMemo(
    () => parseMarkdownDocument(project, includeToc),
    [project, includeToc]
  );
  const { cover, frontMatter, thesis } = parsedDoc;

  const { html, bibliographyHtml, tocEntries } = useMemo(() => {
    const md = new MarkdownIt({ html: true, linkify: false }).use(footnotePlugin);

    const combinedRefs = [project.bibtex?.trim(), parsedDoc.embeddedReferences?.trim()]
      .filter(Boolean)
      .join('\n\n');

    const { markdownWithTokens, blocks: editorialBlocks } = extractEditorialBlocks(
      parsedDoc.bodyMarkdown
    );
    const {
      markdown: crossRefMd,
      tableCaptionsById,
      tableNotesById,
    } = resolveTableCaptionsAndCrossRefs(markdownWithTokens, style);
    const { processedMarkdown, citedEntries } = processCitationsInMarkdown(
      crossRefMd,
      combinedRefs,
      style.citations.style,
      style.numerals
    );

    const withBreaks = processedMarkdown.replace(
      /(?:<!--\s*pagebreak\s*-->|\\pagebreak)/gi,
      '\n<div class="pagebreak-marker"><span>شکست صفحه (Page Break)</span></div>\n'
    );

    let rendered = renderMathInHtml(md.render(withBreaks));

    for (const [id, blk] of editorialBlocks.entries()) {
      let blockHtml = '';
      if (blk.kind === 'part') {
        blockHtml = `<div class="pv-part-divider"><div class="pv-part-label">• ${escapeHtml(blk.title || 'بخش')} •</div><div class="pv-part-title">${escapeHtml(blk.body)}</div></div>`;
      } else if (blk.kind === 'epigraph') {
        const lines = blk.body.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const quoteBody = lines.length > 1 ? lines.slice(0, -1).join(' ') : blk.body;
        const attr = lines.length > 1 ? lines[lines.length - 1] : blk.title;
        blockHtml = `<div class="pv-epigraph"><p class="pv-epigraph-quote">${escapeHtml(quoteBody)}</p>${attr ? `<p class="pv-epigraph-attr">${escapeHtml(attr)}</p>` : ''}</div>`;
      } else if (blk.kind === 'summary') {
        blockHtml = `<div class="pv-summary-box"><div class="pv-summary-title">${escapeHtml(blk.title || 'نکته کلیدی')}</div><p>${escapeHtml(blk.body)}</p></div>`;
      }
      rendered = rendered.replace(new RegExp(`<!--\\s*${id}\\s*-->`, 'g'), blockHtml);
    }

    let tblPreviewIdx = 0;
    for (const [id, meta] of tableCaptionsById.entries()) {
      tblPreviewIdx += 1;
      const prefix = style.language === 'fa' ? 'جدول' : 'Table';
      const capHtml = `<div class="pv-table-caption">${prefix} ${formatNumber(tblPreviewIdx, style.numerals)}: ${escapeHtml(meta.title)}</div>`;
      rendered = rendered.replace(new RegExp(`<!--\\s*${id}\\s*-->`, 'g'), capHtml);
    }

    for (const [id, noteText] of tableNotesById.entries()) {
      const noteIsLatin = !/[\u0600-\u06FF]/.test(noteText);
      const noteHtml = `<div class="pv-table-note" dir="${noteIsLatin ? 'ltr' : style.direction}">${escapeHtml(noteText)}</div>`;
      rendered = rendered.replace(new RegExp(`<!--\\s*${id}\\s*-->`, 'g'), noteHtml);
    }

    const collectedToc: Array<{ level: number; text: string }> = [];
    const counters = [0, 0, 0, 0];
    const sep = style.language === 'fa' ? '-' : '.';

    rendered = rendered.replace(/<(h[1-4])>([\s\S]*?)<\/\1>/g, (_m, tag: string, inner: string) => {
      const lvl = Number(tag.slice(1));
      counters[lvl - 1] += 1;
      for (let k = lvl; k < 4; k++) counters[k] = 0;
      const plain = inner.replace(/<[^>]+>/g, '').trim();
      if (lvl <= 3) {
        const prefixStr =
          style.editorial.autoNumberHeadings && !(lvl === 1 && style.editorial.chapterTitleOnSeparatePage)
            ? `${counters.slice(0, lvl).map((n) => formatNumber(n, style.numerals)).join(sep)}. `
            : '';
        collectedToc.push({ level: lvl, text: `${prefixStr}${plain}` });
      }
      if (
        style.editorial.autoNumberHeadings &&
        !(lvl === 1 && style.editorial.chapterTitleOnSeparatePage)
      ) {
        const nums = counters.slice(0, lvl).map((n) => formatNumber(n, style.numerals));
        return `<${tag}><span class="pv-hnum">${nums.join(sep)}. </span>${inner}</${tag}>`;
      }
      return `<${tag}>${inner}</${tag}>`;
    });

    for (const [path, url] of Object.entries(resolvedUrls)) {
      rendered = rendered.split(`src="${path}"`).join(`src="${url}"`);
    }

    const bibItems = citedEntries
      .map((entry, idx) => {
        const latin = isLatinBibEntry(entry);
        const formatted = formatBibliographyEntry(
          entry,
          style.citations.style,
          idx,
          style.numerals
        );
        const text = latin ? formatted : normalizeTextSegment(formatted, style);
        return `<p dir="${latin ? 'ltr' : style.direction}" style="text-align:${latin ? 'left' : 'inherit'};padding-inline-start:${style.citations.hangingIndentMm}mm;text-indent:-${style.citations.hangingIndentMm}mm;font-family:${latin ? `"${style.fonts.latinFallback || 'Times New Roman'}", serif` : 'inherit'};">${escapeHtml(text)}</p>`;
      })
      .join('');

    const bibSection =
      citedEntries.length > 0
        ? `<div class="pagebreak-marker"><span>بخش منابع</span></div><h1>${escapeHtml(style.citations.bibliographyHeading)}</h1>${bibItems}`
        : '';

    return { html: rendered, bibliographyHtml: bibSection, tocEntries: collectedToc };
  }, [parsedDoc, project.bibtex, style, resolvedUrls]);

  const sheetWidthPx = Math.round(Math.min(700, Math.max(360, style.page.widthMm * 3.15)));
  const sheetMinHeightPx = Math.round(sheetWidthPx * (style.page.heightMm / style.page.widthMm));
  const coverUrl = cover.coverImagePath ? resolvedUrls[cover.coverImagePath] : null;
  const bismillahUrl = thesis.bismillahImagePath ? resolvedUrls[thesis.bismillahImagePath] : null;
  const signatureUrl = thesis.signatureImagePath ? resolvedUrls[thesis.signatureImagePath] : null;

  const paddingTop = `${Math.round(style.page.marginsMm.top * 1.45)}px`;
  const paddingBottom = `${Math.round(style.page.marginsMm.bottom * 1.45)}px`;
  const paddingInner = `${Math.round(style.page.marginsMm.inner * 1.45)}px`;
  const paddingOuter = `${Math.round(style.page.marginsMm.outer * 1.45)}px`;

  const abbrRows = thesis.enabled
    ? [...parseAbbreviations(thesis.abbreviations)].sort((a, b) =>
        a.symbol.localeCompare(b.symbol, 'en', { sensitivity: 'base' })
      )
    : [];

  const hasFrontMatter = Boolean(
    frontMatter.copyrightText?.trim() ||
      frontMatter.dedication?.trim() ||
      frontMatter.abstract?.trim() ||
      frontMatter.tocColophon?.trim() ||
      (parsedDoc.includeToc && tocEntries.length > 0) ||
      (thesis.enabled &&
        (thesis.declarationText?.trim() ||
          thesis.copyrightRulesText?.trim() ||
          thesis.acknowledgements?.trim() ||
          abbrRows.length > 0))
  );

  const hasEnglishBack = Boolean(
    thesis.enabled &&
      (thesis.englishDeclaration?.trim() ||
        thesis.englishAbstract?.trim() ||
        thesis.englishTitle?.trim())
  );

  const tableStyleVariant = style.tableStyle ?? 'grid';
  const tableVariantCss =
    tableStyleVariant === 'academic'
      ? `
        .pv-scoped table { border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; }
        .pv-scoped th, .pv-scoped td { border: none; }
        .pv-scoped th { background: transparent; border-bottom: 1.5px solid #0f172a; font-weight: 700; }
      `
      : tableStyleVariant === 'darkHeader'
        ? `
          .pv-scoped table { border-top: 1px solid #1e293b; border-bottom: 1.5px solid #1e293b; }
          .pv-scoped th, .pv-scoped td { border: none; border-bottom: 1px solid #cbd5e1; }
          .pv-scoped th { background: #1e293b; color: #ffffff; font-weight: 700; }
          .pv-scoped tbody tr:nth-child(even) td { background: #f8fafc; }
        `
        : '';

  const dynamicPreviewCss = `
    .pv-scoped {
      font-family: "${style.fonts.body}", "Vazirmatn", serif;
      font-size: ${style.body.fontSizePt}pt;
      line-height: ${style.body.lineSpacing};
      text-align: ${style.body.alignment === 'both' ? 'justify' : style.body.alignment};
    }
    .pv-scoped p {
      margin-top: ${style.body.spaceBeforePt}pt;
      margin-bottom: ${style.body.spaceAfterPt}pt;
      text-indent: ${style.body.firstLineIndentMm}mm;
    }
    ${style.body.noIndentAfterHeading ? '.pv-scoped h1 + p, .pv-scoped h2 + p, .pv-scoped h3 + p, .pv-scoped h4 + p { text-indent: 0; }' : ''}
    .pv-scoped h1 {
      font-family: "${style.fonts.heading}", "${style.fonts.body}", sans-serif;
      font-size: ${style.headings.h1.fontSizePt}pt;
      text-align: ${style.headings.h1.alignment === 'both' ? 'justify' : style.headings.h1.alignment};
      font-weight: ${style.headings.h1.bold ? 700 : 400};
      ${style.headings.h1.colorHex ? `color: #${style.headings.h1.colorHex};` : ''}
      margin-top: ${style.editorial.chapterTitleOnSeparatePage ? 40 : style.headings.h1.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h1.spaceAfterPt}pt;
      ${
        style.editorial.chapterTitleOnSeparatePage
          ? 'padding: 52px 16px; border: 1px dashed #cbd5e1; border-radius: 6px; background: #f8fafc;'
          : ''
      }
    }
    .pv-scoped h2 {
      font-family: "${style.fonts.heading}", "${style.fonts.body}", sans-serif;
      font-size: ${style.headings.h2.fontSizePt}pt;
      text-align: ${style.headings.h2.alignment === 'both' ? 'justify' : style.headings.h2.alignment};
      font-weight: ${style.headings.h2.bold ? 700 : 400};
      ${style.headings.h2.colorHex ? `color: #${style.headings.h2.colorHex};` : ''}
      margin-top: ${style.headings.h2.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h2.spaceAfterPt}pt;
    }
    .pv-scoped h3 {
      font-family: "${style.fonts.heading}", "${style.fonts.body}", sans-serif;
      font-size: ${style.headings.h3.fontSizePt}pt;
      text-align: ${style.headings.h3.alignment === 'both' ? 'justify' : style.headings.h3.alignment};
      font-style: ${style.headings.h3.italic ? 'italic' : 'normal'};
      margin-top: ${style.headings.h3.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h3.spaceAfterPt}pt;
    }
    .pv-scoped h4 {
      font-family: "${style.fonts.heading}", "${style.fonts.body}", sans-serif;
      font-size: ${style.headings.h4.fontSizePt}pt;
      font-style: ${style.headings.h4.italic ? 'italic' : 'normal'};
      ${style.headings.h4.colorHex ? `color: #${style.headings.h4.colorHex};` : ''}
      margin-top: ${style.headings.h4.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h4.spaceAfterPt}pt;
    }
    .pv-scoped table { font-size: ${style.tableFontSizePt}pt; }
    .pv-table-caption {
      text-align: center;
      font-family: "${style.fonts.caption}", "${style.fonts.body}", sans-serif;
      font-size: ${style.captionFontSizePt}pt;
      font-weight: 700;
      margin: 12px 0 4px;
      color: #1e293b;
    }
    .pv-table-note {
      font-family: "${style.fonts.footnote}", "${style.fonts.body}", serif;
      font-size: ${style.citations.footnoteFontSizePt}pt;
      line-height: 1.2;
      color: #475569;
      margin: 4px 0 14px;
    }
    .pv-scoped .math-display {
      text-align: ${style.editorial.mathAlignment === 'left' ? 'left' : 'center'};
    }
    ${tableVariantCss}
    .pv-scoped pre {
      font-size: ${style.codeFontSizePt}pt;
      font-family: "${style.fonts.monospace}", monospace;
      unicode-bidi: plaintext;
    }
    .pv-scoped .footnotes {
      margin-top: 24px;
      padding-top: 8px;
      border-top: 1px solid #94a3b8;
      font-family: "${style.fonts.footnote}", "${style.fonts.body}", serif;
      font-size: ${style.citations.footnoteFontSizePt}pt;
      line-height: ${style.citations.footnoteLineSpacing};
    }
    .pv-scoped .footnotes p { text-indent: 0; }
  `;

  return (
    <div className="preview-pane">
      <style>{dynamicPreviewCss}</style>

      <div className="preview-geometry-badge">
        <span>
          قطع: {style.page.presetName} ({style.page.widthMm}×{style.page.heightMm} mm)
        </span>
        <span>•</span>
        <span>
          فونت: {style.fonts.body} ({style.body.fontSizePt}pt)
        </span>
        <span>•</span>
        <span>
          حاشیه: {style.page.marginsMm.top}/{style.page.marginsMm.bottom}/{style.page.marginsMm.inner}/{style.page.marginsMm.outer} mm
        </span>
      </div>

      {thesis.enabled && thesis.includeBismillah && (
        <div
          className="book-sheet cover-sheet"
          dir="rtl"
          style={{
            maxWidth: sheetWidthPx,
            minHeight: Math.round(sheetMinHeightPx * 0.65),
            fontFamily: `"${style.fonts.heading}", "Vazirmatn", serif`,
          }}
        >
          <div className="sheet-footer-tag">صفحه بسم‌الله (بدون شماره صفحه)</div>
          {bismillahUrl ? (
            <img
              src={bismillahUrl}
              alt="بسم الله الرحمن الرحیم"
              style={{ maxWidth: '68%', maxHeight: 220, objectFit: 'contain' }}
            />
          ) : (
            <div style={{ fontSize: '20pt', fontWeight: 700 }}>بسم الله الرحمن الرحیم</div>
          )}
        </div>
      )}

      {cover.enabled && (
        <div
          className="book-sheet cover-sheet"
          dir={style.direction}
          style={{
            maxWidth: sheetWidthPx,
            minHeight: Math.round(sheetMinHeightPx * 0.78),
            padding: cover.fullImageOnly && coverUrl ? 0 : undefined,
            fontFamily: `"${style.fonts.heading}", "${style.fonts.body}", sans-serif`,
          }}
        >
          {!(cover.fullImageOnly && coverUrl) && (
            <div className="sheet-footer-tag">صفحه جلد / عنوان (بدون شماره صفحه)</div>
          )}
          {cover.fullImageOnly && coverUrl ? (
            <img
              src={coverUrl}
              alt="جلد کتاب"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : thesis.enabled ? (
            <>
              {coverUrl && (
                <img
                  src={coverUrl}
                  alt="لوگو دانشگاه"
                  style={{ width: 64, height: 64, objectFit: 'contain', marginBottom: 12 }}
                />
              )}
              {thesis.university && <div style={{ fontWeight: 700 }}>{thesis.university}</div>}
              {thesis.faculty && <div style={{ fontWeight: 700 }}>{thesis.faculty}</div>}
              {thesis.degree && (
                <div style={{ margin: '6px 0 24px', color: '#334155' }}>{thesis.degree}</div>
              )}
              <div style={{ fontSize: '11pt', color: '#64748b' }}>عنوان:</div>
              <h1 style={{ fontSize: '16pt', margin: '6px 0 24px' }}>
                {cover.title || project.name}
              </h1>
              {thesis.supervisor && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: '10pt', color: '#64748b' }}>استاد راهنما:</div>
                  <strong>{thesis.supervisor}</strong>
                </div>
              )}
              {thesis.advisor && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: '10pt', color: '#64748b' }}>استاد مشاور:</div>
                  <strong>{thesis.advisor}</strong>
                </div>
              )}
              {cover.author && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: '10pt', color: '#64748b' }}>نگارنده:</div>
                  <strong>{cover.author}</strong>
                </div>
              )}
              {(cover.year || thesis.registerNumber) && (
                <div style={{ fontSize: '10.5pt', color: '#475569', marginTop: 12 }}>
                  {cover.year}{' '}
                  {thesis.registerNumber ? `• شماره پایان‌نامه: ${thesis.registerNumber}` : ''}
                </div>
              )}
            </>
          ) : (
            <>
              {coverUrl && (
                <img
                  src={coverUrl}
                  alt="جلد کتاب"
                  style={{ maxHeight: 240, marginBottom: 24, borderRadius: 4 }}
                />
              )}
              <h1 style={{ fontSize: '26pt', margin: '0 0 12px' }}>
                {cover.title || project.name}
              </h1>
              {cover.subtitle && (
                <p style={{ fontSize: '14pt', color: '#475569', margin: '0 0 32px' }}>
                  {cover.subtitle}
                </p>
              )}
              {cover.author && (
                <p style={{ fontSize: '13pt', fontWeight: 700, margin: '20px 0 8px' }}>
                  {cover.author}
                </p>
              )}
              {(cover.publisher || cover.year) && (
                <p style={{ fontSize: '10.5pt', color: '#64748b', marginTop: 28 }}>
                  {[cover.publisher, cover.year].filter(Boolean).join(' — ')}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {hasFrontMatter && (
        <div
          className="book-sheet pv-scoped"
          dir={style.direction}
          style={{
            maxWidth: sheetWidthPx,
            paddingTop,
            paddingBottom,
            paddingInlineStart: paddingInner,
            paddingInlineEnd: paddingOuter,
          }}
        >
          {thesis.enabled && thesis.declarationText?.trim() && (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ textAlign: 'center' }}>اظهارنامه دانشجو</h3>
              <p style={{ textIndent: 0 }}>{thesis.declarationText}</p>
              {signatureUrl && (
                <div style={{ textAlign: 'end', marginTop: 10 }}>
                  <img
                    src={signatureUrl}
                    alt="امضای دانشجو"
                    style={{ maxHeight: 60, display: 'inline-block' }}
                  />
                </div>
              )}
            </div>
          )}
          {thesis.enabled && thesis.copyrightRulesText?.trim() && (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ textAlign: 'center' }}>حق چاپ، نشر و مالکیت معنوی پایان‌نامه</h3>
              <p style={{ textIndent: 0, whiteSpace: 'pre-line' }}>{thesis.copyrightRulesText}</p>
              {signatureUrl && (
                <div style={{ textAlign: 'end', marginTop: 10 }}>
                  <img
                    src={signatureUrl}
                    alt="امضای دانشجو"
                    style={{ maxHeight: 60, display: 'inline-block' }}
                  />
                </div>
              )}
            </div>
          )}
          {frontMatter.copyrightText?.trim() && (
            <div style={{ marginBottom: 20, color: '#475569', whiteSpace: 'pre-line' }}>
              {frontMatter.copyrightText}
            </div>
          )}
          {frontMatter.dedication?.trim() && (
            <div style={{ textAlign: 'center', fontStyle: 'italic', margin: '24px 0' }}>
              {frontMatter.dedication}
            </div>
          )}
          {thesis.enabled && thesis.acknowledgements?.trim() && (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ textAlign: 'center' }}>سپاسگزاری</h3>
              <p style={{ textIndent: 0 }}>{thesis.acknowledgements}</p>
            </div>
          )}
          {frontMatter.abstract?.trim() && (
            <div style={{ marginBottom: 24 }}>
              <h2 style={{ textAlign: 'center', marginBottom: 10 }}>
                {style.language === 'fa' ? 'چکیده' : 'Abstract'}
              </h2>
              <p style={{ textIndent: 0 }}>{frontMatter.abstract}</p>
              {frontMatter.keywords?.trim() && (
                <p style={{ textIndent: 0, marginTop: 12 }}>
                  <strong>{style.language === 'fa' ? 'کلمات کلیدی: ' : 'Keywords: '}</strong>
                  {frontMatter.keywords}
                </p>
              )}
            </div>
          )}
          {abbrRows.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ textAlign: 'center' }}>فهرست علائم و اختصارات</h3>
              <table
                dir="ltr"
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontFamily: `"${style.fonts.latinFallback || 'Times New Roman'}", serif`,
                  fontSize: '13pt',
                }}
              >
                <tbody>
                  {abbrRows.map((r, i) => (
                    <tr key={`${r.symbol}-${i}`}>
                      <td style={{ border: 'none', padding: '3px 8px', textAlign: 'left', width: '25%' }}>
                        {r.symbol}
                      </td>
                      <td style={{ border: 'none', padding: '3px 8px', textAlign: 'left' }}>
                        {r.meaning}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {parsedDoc.includeToc && tocEntries.length > 0 && (
            <div className="pv-toc-box">
              <h3 style={{ textAlign: 'center', marginBottom: 8 }}>
                {style.language === 'fa' ? 'فهرست مطالب' : 'Table of Contents'}
              </h3>
              {thesis.enabled && style.language === 'fa' && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontWeight: 700,
                    fontSize: '0.9em',
                    marginBottom: 6,
                    borderBottom: '1px solid #cbd5e1',
                    paddingBottom: 4,
                  }}
                >
                  <span>عنوان</span>
                  <span>صفحه</span>
                </div>
              )}
              {tocEntries.map((entry, idx) => (
                <div key={idx} className={`pv-toc-row pv-toc-l${entry.level}`}>
                  <span>{entry.text}</span>
                </div>
              ))}
            </div>
          )}
          {frontMatter.tocColophon?.trim() && (
            <div
              style={{
                borderTop: '1px solid #cbd5e1',
                paddingTop: 12,
                marginTop: 16,
                textAlign: 'center',
                fontSize: '9.5pt',
                color: '#475569',
                whiteSpace: 'pre-line',
              }}
            >
              {frontMatter.tocColophon}
            </div>
          )}
          {style.headerFooter.frontMatterNumberFormat !== 'none' && (
            <div className="sheet-page-num">
              {style.headerFooter.frontMatterNumberFormat === 'persianAlpha' ? 'الف' : 'i'}
            </div>
          )}
        </div>
      )}

      <div
        className="book-sheet preview-content pv-scoped"
        dir={style.direction}
        style={{
          maxWidth: sheetWidthPx,
          minHeight: Math.round(sheetMinHeightPx * 0.85),
          paddingTop,
          paddingBottom,
          paddingInlineStart: paddingInner,
          paddingInlineEnd: paddingOuter,
        }}
      >
        <div dangerouslySetInnerHTML={{ __html: html + bibliographyHtml }} />
        {style.headerFooter.showPageNumbers && (
          <div
            className={`sheet-page-num ${
              style.headerFooter.pageNumberPosition === 'footerOuter' ? 'outer-ruled' : ''
            }`}
          >
            {formatNumber(1, style.numerals)}
          </div>
        )}
      </div>

      {hasEnglishBack && (
        <div
          className="book-sheet"
          dir="ltr"
          style={{
            maxWidth: sheetWidthPx,
            fontFamily: `"${style.fonts.latinFallback || 'Times New Roman'}", serif`,
            fontSize: '12pt',
            lineHeight: 1.5,
            textAlign: 'justify',
            paddingTop,
            paddingBottom,
            paddingInlineStart: paddingInner,
            paddingInlineEnd: paddingOuter,
          }}
        >
          {/* Exact Alborz Order: 1. Declaration -> 2. Abstract -> 3. English Title Page */}
          {thesis.englishDeclaration?.trim() && (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ textAlign: 'center' }}>Declaration</h3>
              <p style={{ whiteSpace: 'pre-line' }}>{thesis.englishDeclaration}</p>
              {signatureUrl && (
                <div style={{ textAlign: 'right', marginTop: 10 }}>
                  <img
                    src={signatureUrl}
                    alt="Student Signature"
                    style={{ maxHeight: 55, display: 'inline-block' }}
                  />
                </div>
              )}
            </div>
          )}
          {thesis.englishAbstract?.trim() && (
            <div style={{ marginBottom: 24, borderTop: '1px dashed #cbd5e1', paddingTop: 18 }}>
              <h3 style={{ fontSize: '14pt', fontWeight: 700 }}>Abstract:</h3>
              <p style={{ textIndent: '5mm' }}>{thesis.englishAbstract}</p>
              {thesis.englishKeywords?.trim() && (
                <p style={{ textIndent: '5mm' }}>
                  <strong>Keywords: </strong>
                  {thesis.englishKeywords}
                </p>
              )}
            </div>
          )}
          {thesis.englishTitle?.trim() && (
            <div
              style={{
                textAlign: 'center',
                marginTop: 24,
                borderTop: '1px dashed #cbd5e1',
                paddingTop: 20,
                lineHeight: 1.35,
              }}
            >
              {coverUrl && (
                <img
                  src={coverUrl}
                  alt="University Logo"
                  style={{ width: 58, height: 58, objectFit: 'contain', marginBottom: 10 }}
                />
              )}
              {thesis.englishUniversity && (
                <div>
                  <strong>{thesis.englishUniversity}</strong>
                </div>
              )}
              {thesis.englishFaculty && (
                <div>
                  <strong>{thesis.englishFaculty}</strong>
                </div>
              )}
              {thesis.englishDegree && (
                <div style={{ margin: '8px 0 16px' }}>
                  <strong>{thesis.englishDegree}</strong>
                </div>
              )}
              <div style={{ fontSize: '11pt' }}>Title:</div>
              <h2 style={{ fontSize: '16pt', margin: '8px 0 16px' }}>{thesis.englishTitle}</h2>
              {thesis.englishSupervisor && (
                <div>
                  <strong>Supervisor(s): </strong>
                  {thesis.englishSupervisor}
                </div>
              )}
              {thesis.englishAdvisor && (
                <div>
                  <strong>Consultant(s): </strong>
                  {thesis.englishAdvisor}
                </div>
              )}
              {thesis.englishAuthor && (
                <div style={{ marginTop: 12 }}>
                  <strong>By: {thesis.englishAuthor}</strong>
                </div>
              )}
              {thesis.englishYear && <div style={{ marginTop: 8 }}>Year: {thesis.englishYear}</div>}
              {thesis.registerNumber && <div>Register number: {thesis.registerNumber}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
