import MarkdownIt from 'markdown-it';
import footnotePlugin from 'markdown-it-footnote';
import type { BookProject, FontAsset } from '../types/book';
import type { MediaAsset } from '../storage/db';
import { formatBibliographyEntry, isLatinBibEntry, processCitationsInMarkdown } from './citations';
import { normalizeTextSegment } from './orthography';
import { renderMathInHtml } from './mathAndFrontmatter';
import { extractEditorialBlocks, parseAbbreviations } from './editorialBlocks';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fontFormatToCss(fmt: FontAsset['format']): string {
  if (fmt === 'woff2') return 'woff2';
  if (fmt === 'otf') return 'opentype';
  return 'truetype';
}

function fontFormatToMime(fmt: FontAsset['format']): string {
  if (fmt === 'woff2') return 'font/woff2';
  if (fmt === 'otf') return 'font/otf';
  return 'font/ttf';
}

export async function exportProjectToPdf(
  project: BookProject,
  mediaAssets: MediaAsset[],
  uploadedFonts: FontAsset[]
): Promise<void> {
  const { style, cover, frontMatter, thesis } = project;
  const isRtl = style.direction === 'rtl';
  const tempObjectUrls: string[] = [];

  const fontFaceRules = uploadedFonts
    .filter((f) => Boolean(f.buffer))
    .map((f) => {
      const url = URL.createObjectURL(new Blob([f.buffer!], { type: fontFormatToMime(f.format) }));
      tempObjectUrls.push(url);
      return `@font-face {
        font-family: "${f.family.replace(/"/g, '\\"')}";
        src: url("${url}") format("${fontFormatToCss(f.format)}");
        font-weight: ${f.weight};
        font-style: ${f.style};
      }`;
    })
    .join('\n');

  const mediaUrlMap = new Map<string, string>();
  for (const m of mediaAssets) {
    const url = URL.createObjectURL(new Blob([m.buffer], { type: m.mimeType }));
    tempObjectUrls.push(url);
    mediaUrlMap.set(m.path, url);
  }

  const md = new MarkdownIt({ html: true, linkify: true }).use(footnotePlugin);
  const rawBody = project.markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  const { markdownWithTokens, blocks: editorialBlocks } = extractEditorialBlocks(rawBody);
  const { processedMarkdown, citedEntries } = processCitationsInMarkdown(
    markdownWithTokens,
    project.bibtex,
    style.citations.style,
    style.numerals
  );

  const withBreaks = processedMarkdown.replace(
    /(?:<!--\s*pagebreak\s*-->|\\pagebreak)/gi,
    '\n<div class="explicit-pagebreak"></div>\n'
  );

  let bodyHtml = renderMathInHtml(md.render(withBreaks));
  for (const [id, blk] of editorialBlocks.entries()) {
    let blockHtml = '';
    if (blk.kind === 'part') {
      blockHtml = `<section class="part-divider"><p class="part-label">• ${escapeHtml(blk.title || (style.language === 'fa' ? 'بخش' : 'Part'))} •</p><h1>${escapeHtml(blk.body)}</h1></section>`;
    } else if (blk.kind === 'epigraph') {
      const lines = blk.body.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const quoteBody = lines.length > 1 ? lines.slice(0, -1).join(' ') : blk.body;
      const attr = lines.length > 1 ? lines[lines.length - 1] : blk.title;
      blockHtml = `<div class="epigraph-box"><p class="epigraph-quote">${escapeHtml(quoteBody)}</p>${attr ? `<p class="epigraph-attr">${escapeHtml(attr)}</p>` : ''}</div>`;
    } else if (blk.kind === 'summary') {
      blockHtml = `<div class="summary-box"><h4>${escapeHtml(blk.title || (style.language === 'fa' ? 'خلاصه ایده' : 'Key Idea'))}</h4><p>${escapeHtml(blk.body)}</p></div>`;
    }
    bodyHtml = bodyHtml.replace(new RegExp(`<!--\\s*${id}\\s*-->`, 'g'), blockHtml);
  }

  for (const [path, url] of mediaUrlMap.entries()) {
    bodyHtml = bodyHtml.split(`src="${path}"`).join(`src="${url}"`);
  }

  // Bismillah & Cover
  const bismillahHtml =
    thesis?.enabled && thesis.includeBismillah
      ? `<section class="bismillah-page"><h2>بسم الله الرحمن الرحیم</h2></section>`
      : '';

  const coverImgUrl = cover.coverImagePath ? mediaUrlMap.get(cover.coverImagePath) : undefined;
  let coverHtml = '';
  if (cover.enabled) {
    if (cover.fullImageOnly && coverImgUrl) {
      coverHtml = `<section class="cover-page cover-full-image"><img src="${coverImgUrl}" alt="cover" /></section>`;
    } else if (thesis?.enabled) {
      coverHtml = `<section class="cover-page thesis-cover">
        ${coverImgUrl ? `<img class="thesis-logo" src="${coverImgUrl}" alt="logo" />` : ''}
        ${thesis.university ? `<p class="tc-line">${escapeHtml(thesis.university)}</p>` : ''}
        ${thesis.faculty ? `<p class="tc-line">${escapeHtml(thesis.faculty)}</p>` : ''}
        ${thesis.degree ? `<p class="tc-line tc-gap">${escapeHtml(thesis.degree)}</p>` : ''}
        <p class="tc-label">عنوان:</p>
        <h1 class="tc-title">${escapeHtml(cover.title || project.name)}</h1>
        ${thesis.supervisor ? `<p class="tc-label">استاد راهنما:</p><p class="tc-line">${escapeHtml(thesis.supervisor)}</p>` : ''}
        ${thesis.advisor ? `<p class="tc-label">استاد مشاور:</p><p class="tc-line">${escapeHtml(thesis.advisor)}</p>` : ''}
        ${cover.author ? `<p class="tc-label">نگارنده:</p><p class="tc-line">${escapeHtml(cover.author)}</p>` : ''}
        ${cover.year ? `<p class="tc-meta">${escapeHtml(cover.year)}</p>` : ''}
        ${thesis.registerNumber ? `<p class="tc-meta">شماره پایان‌نامه: ${escapeHtml(thesis.registerNumber)}</p>` : ''}
      </section>`;
    } else {
      coverHtml = `<section class="cover-page">
        ${coverImgUrl ? `<img class="cover-img" src="${coverImgUrl}" alt="cover" />` : ''}
        <h1 class="cover-title">${escapeHtml(cover.title || project.name)}</h1>
        ${cover.subtitle ? `<p class="cover-subtitle">${escapeHtml(cover.subtitle)}</p>` : ''}
        ${cover.author ? `<p class="cover-author">${escapeHtml(cover.author)}</p>` : ''}
        ${
          cover.publisher || cover.year
            ? `<p class="cover-imprint">${escapeHtml([cover.publisher, cover.year].filter(Boolean).join(' — '))}</p>`
            : ''
        }
      </section>`;
    }
  }

  // Front Matter HTML
  const frontMatterSections: string[] = [];
  if (thesis?.enabled && thesis.declarationText?.trim()) {
    frontMatterSections.push(
      `<section class="front-page"><h2 style="text-align:center;">اظهارنامه دانشجو</h2><p>${escapeHtml(thesis.declarationText.trim())}</p></section>`
    );
  }
  if (thesis?.enabled && thesis.copyrightRulesText?.trim()) {
    frontMatterSections.push(
      `<section class="front-page"><h2 style="text-align:center;">حق چاپ، نشر و مالکیت معنوی پایان‌نامه</h2><p style="white-space:pre-line;">${escapeHtml(thesis.copyrightRulesText.trim())}</p></section>`
    );
  }
  if (frontMatter?.copyrightText?.trim()) {
    frontMatterSections.push(
      `<section class="front-page copyright-page"><p>${escapeHtml(frontMatter.copyrightText.trim()).replace(/\n/g, '<br/>')}</p></section>`
    );
  }
  if (frontMatter?.dedication?.trim() || (thesis?.enabled && thesis.acknowledgements?.trim())) {
    frontMatterSections.push(
      `<section class="front-page">
        ${frontMatter?.dedication?.trim() ? `<div class="dedication-page"><h3>تقدیم به</h3><p>${escapeHtml(frontMatter.dedication.trim())}</p></div>` : ''}
        ${thesis?.enabled && thesis.acknowledgements?.trim() ? `<div style="margin-top:24pt;"><h3 style="text-align:center;">سپاسگزاری</h3><p>${escapeHtml(thesis.acknowledgements.trim())}</p></div>` : ''}
      </section>`
    );
  }
  if (frontMatter?.abstract?.trim()) {
    frontMatterSections.push(
      `<section class="front-page abstract-page">
        <h2>${style.language === 'fa' ? 'چکیده' : 'Abstract'}</h2>
        <p>${escapeHtml(frontMatter.abstract.trim())}</p>
        ${
          frontMatter.keywords?.trim()
            ? `<p class="keywords"><strong>${style.language === 'fa' ? 'کلیدواژه‌ها: ' : 'Keywords: '}</strong>${escapeHtml(frontMatter.keywords.trim())}</p>`
            : ''
        }
      </section>`
    );
  }
  const abbrRows = thesis?.enabled ? parseAbbreviations(thesis.abbreviations) : [];
  if (abbrRows.length > 0) {
    frontMatterSections.push(
      `<section class="front-page">
        <h2 style="text-align:center;">فهرست علائم و اختصارات</h2>
        <table dir="ltr" style="text-align:left;">
          <tbody>${abbrRows.map((r) => `<tr><td style="font-weight:700;width:28%;text-align:left;">${escapeHtml(r.symbol)}</td><td style="text-align:left;">${escapeHtml(r.meaning)}</td></tr>`).join('')}</tbody>
        </table>
      </section>`
    );
  }
  if (frontMatter?.tocColophon?.trim()) {
    frontMatterSections.push(
      `<section class="front-page colophon-box"><p style="white-space:pre-line;text-align:center;">${escapeHtml(frontMatter.tocColophon.trim())}</p></section>`
    );
  }

  const bibHtml =
    citedEntries.length > 0
      ? `<section class="bib-section">
          <h1>${escapeHtml(style.citations.bibliographyHeading)}</h1>
          ${citedEntries
            .map((entry, idx) => {
              const latin = isLatinBibEntry(entry);
              const formatted = formatBibliographyEntry(
                entry,
                style.citations.style,
                idx,
                style.numerals
              );
              const text = latin ? formatted : normalizeTextSegment(formatted, style);
              return `<p class="bib-entry ${latin ? 'bib-latin' : ''}" dir="${latin ? 'ltr' : style.direction}">${escapeHtml(text)}</p>`;
            })
            .join('\n')}
        </section>`
      : '';

  // English Back Matter (Thesis)
  let englishBackHtml = '';
  if (
    thesis?.enabled &&
    (thesis.englishAbstract?.trim() || thesis.englishDeclaration?.trim() || thesis.englishTitle?.trim())
  ) {
    englishBackHtml = `<div class="english-back" dir="ltr">
      ${
        thesis.englishAbstract?.trim()
          ? `<section class="en-page"><h2>Abstract</h2><p>${escapeHtml(thesis.englishAbstract.trim())}</p>${thesis.englishKeywords?.trim() ? `<p><strong>Keywords: </strong>${escapeHtml(thesis.englishKeywords.trim())}</p>` : ''}</section>`
          : ''
      }
      ${
        thesis.englishDeclaration?.trim()
          ? `<section class="en-page"><h2 style="text-align:center;">Declaration</h2><p>${escapeHtml(thesis.englishDeclaration.trim())}</p></section>`
          : ''
      }
      ${
        thesis.englishTitle?.trim()
          ? `<section class="en-page en-cover">
              ${thesis.englishUniversity ? `<p><strong>${escapeHtml(thesis.englishUniversity)}</strong></p>` : ''}
              ${thesis.englishFaculty ? `<p><strong>${escapeHtml(thesis.englishFaculty)}</strong></p>` : ''}
              ${thesis.englishDegree ? `<p>${escapeHtml(thesis.englishDegree)}</p>` : ''}
              <h1 style="margin:24pt 0;">${escapeHtml(thesis.englishTitle)}</h1>
              ${thesis.englishSupervisor ? `<p>Supervisor: ${escapeHtml(thesis.englishSupervisor)}</p>` : ''}
              ${thesis.englishAdvisor ? `<p>Advisor: ${escapeHtml(thesis.englishAdvisor)}</p>` : ''}
              ${thesis.englishAuthor ? `<p>By: ${escapeHtml(thesis.englishAuthor)}</p>` : ''}
              ${thesis.englishYear ? `<p>${escapeHtml(thesis.englishYear)}</p>` : ''}
            </section>`
          : ''
      }
    </div>`;
  }

  const katexLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .filter((el) => {
      const href = el.getAttribute('href') || '';
      const txt = el.textContent || '';
      return href.includes('katex') || href.includes('Vazirmatn') || txt.includes('.katex');
    })
    .map((el) => el.outerHTML)
    .join('\n');

  const marginLeft = isRtl ? style.page.marginsMm.outer : style.page.marginsMm.inner;
  const marginRight = isRtl ? style.page.marginsMm.inner : style.page.marginsMm.outer;

  const pageAlign = style.body.alignment === 'both' ? 'justify' : style.body.alignment;
  const h1BreakRule = style.editorial.chapterStartsOnNewPage
    ? 'break-before: page; page-break-before: always;'
    : '';
  const h1AfterBreakRule = style.editorial.chapterTitleOnSeparatePage
    ? 'break-after: page; page-break-after: always; padding-top: 75mm;'
    : 'break-after: avoid; page-break-after: avoid;';
  const fontStack = `"${style.fonts.body}", ${style.fonts.latinFallback ? `"${style.fonts.latinFallback}", ` : ''}"Vazirmatn", serif`;
  const headingFontStack = `"${style.fonts.heading}", ${fontStack}`;

  const printHtml = `<!doctype html>
<html lang="${style.language}" dir="${style.direction}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(cover.title || project.name)}</title>
  ${katexLinks}
  <style>
    ${fontFaceRules}

    @page {
      size: ${style.page.widthMm}mm ${style.page.heightMm}mm;
      margin: ${style.page.marginsMm.top}mm ${marginRight}mm ${style.page.marginsMm.bottom}mm ${marginLeft}mm;
    }

    ${
      style.page.mirrorMargins
        ? `@page :left {
            margin-left: ${style.page.marginsMm.inner}mm;
            margin-right: ${style.page.marginsMm.outer}mm;
          }
          @page :right {
            margin-left: ${style.page.marginsMm.outer}mm;
            margin-right: ${style.page.marginsMm.inner}mm;
          }`
        : ''
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: ${fontStack};
      font-size: ${style.body.fontSizePt}pt;
      line-height: ${style.body.lineSpacing};
      color: #0f172a;
      direction: ${style.direction};
      text-align: ${pageAlign};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .bismillah-page {
      min-height: 180mm;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: ${headingFontStack};
      font-size: 20pt;
      break-after: page;
      page-break-after: always;
    }

    .cover-page {
      min-height: ${Math.max(120, style.page.heightMm - style.page.marginsMm.top - style.page.marginsMm.bottom - 10)}mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      break-after: page;
      page-break-after: always;
    }
    .cover-full-image img { max-width: 100%; max-height: 100%; object-fit: contain; }
    .thesis-logo { width: 22mm; height: 22mm; object-fit: contain; margin-bottom: 6mm; }
    .tc-line { font-family: ${headingFontStack}; font-size: 14pt; font-weight: 700; margin: 2pt 0; text-indent: 0; }
    .tc-gap { margin-bottom: 18pt; }
    .tc-label { font-family: ${headingFontStack}; font-size: 12pt; color: #475569; margin: 10pt 0 2pt; text-indent: 0; }
    .tc-title { font-family: ${headingFontStack}; font-size: 17pt; margin: 4pt 0 18pt; }
    .tc-meta { font-family: ${headingFontStack}; font-size: 12pt; margin: 4pt 0; text-indent: 0; }
    .cover-img { max-width: 75%; max-height: 90mm; margin-bottom: 14mm; }
    .cover-title { font-family: ${headingFontStack}; font-size: 26pt; margin: 0 0 8mm; }
    .cover-subtitle { font-family: ${headingFontStack}; font-size: 15pt; color: #475569; margin: 0 0 18mm; }
    .cover-author { font-size: 14pt; font-weight: 700; margin: 12mm 0 4mm; }
    .cover-imprint { font-size: 11pt; color: #64748b; margin-top: 20mm; }

    .front-page { break-after: page; page-break-after: always; }
    .dedication-page { padding-top: 30mm; text-align: center; font-style: italic; }
    .abstract-page h2 { text-align: center; font-family: ${headingFontStack}; }
    .explicit-pagebreak { break-before: page; page-break-before: always; }

    .part-divider {
      break-before: page;
      page-break-before: always;
      break-after: page;
      page-break-after: always;
      padding-top: 70mm;
      text-align: center;
    }
    .part-label { font-family: ${headingFontStack}; font-size: 14pt; color: #475569; text-indent: 0; }

    .epigraph-box {
      margin: 8pt 14mm 16pt;
      text-align: center;
      color: #334155;
    }
    .epigraph-quote { font-style: italic; text-indent: 0; margin-bottom: 4pt; }
    .epigraph-attr { font-weight: 700; font-size: ${Math.max(9, style.body.fontSizePt - 1)}pt; color: #64748b; text-indent: 0; }

    .summary-box {
      margin: 10pt 0 14pt;
      padding: 10pt 12pt;
      background: #f8fafc;
      border-inline-start: 3pt solid #334155;
      border-top: 0.75pt solid #cbd5e1;
      border-bottom: 0.75pt solid #cbd5e1;
      break-inside: avoid;
    }
    .summary-box h4 { margin: 0 0 4pt; font-family: ${headingFontStack}; }
    .summary-box p { text-indent: 0; margin: 0; }

    hr { border: none; text-align: center; margin: 14pt 0; }
    hr::after { content: "*   *   *"; color: #64748b; }

    p {
      margin-top: ${style.body.spaceBeforePt}pt;
      margin-bottom: ${style.body.spaceAfterPt}pt;
      text-indent: ${style.body.firstLineIndentMm}mm;
      orphans: 2;
      widows: 2;
    }

    ${style.body.noIndentAfterHeading ? 'h1 + p, h2 + p, h3 + p, h4 + p { text-indent: 0; }' : ''}

    h1, h2, h3, h4 { font-family: ${headingFontStack}; }

    .main-body h1 {
      font-size: ${style.headings.h1.fontSizePt}pt;
      text-align: ${style.headings.h1.alignment === 'both' ? 'justify' : style.headings.h1.alignment};
      margin-top: ${style.editorial.chapterTitleOnSeparatePage ? 0 : style.headings.h1.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h1.spaceAfterPt}pt;
      ${h1BreakRule}
      ${h1AfterBreakRule}
    }
    .main-body h1:first-child { break-before: auto; page-break-before: auto; }

    .main-body h2 {
      font-size: ${style.headings.h2.fontSizePt}pt;
      text-align: ${style.headings.h2.alignment === 'both' ? 'justify' : style.headings.h2.alignment};
      margin-top: ${style.headings.h2.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h2.spaceAfterPt}pt;
      break-after: avoid;
      page-break-after: avoid;
    }
    .main-body h3 {
      font-size: ${style.headings.h3.fontSizePt}pt;
      text-align: ${style.headings.h3.alignment === 'both' ? 'justify' : style.headings.h3.alignment};
      margin-top: ${style.headings.h3.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h3.spaceAfterPt}pt;
      break-after: avoid;
      page-break-after: avoid;
    }
    .main-body h4 {
      font-size: ${style.headings.h4.fontSizePt}pt;
      margin-top: ${style.headings.h4.spaceBeforePt}pt;
      margin-bottom: ${style.headings.h4.spaceAfterPt}pt;
      break-after: avoid;
      page-break-after: avoid;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10pt 0;
      font-size: ${style.tableFontSizePt}pt;
      break-inside: auto;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td { border: 1px solid #cbd5e1; padding: 5pt 6pt; text-align: center; }
    th { background: #e2e8f0; font-weight: 700; }
    img { max-width: 92%; height: auto; display: block; margin: 8pt auto; break-inside: avoid; }
    blockquote { margin: 8pt ${style.blockquoteIndentMm}mm; padding: 4pt 10pt; border-inline-start: 2.5pt solid #64748b; color: #334155; }
    blockquote p { text-indent: 0; }
    pre { direction: ltr; text-align: left; background: #f1f5f9; padding: 8pt 10pt; border-left: 3pt solid #64748b; font-family: "${style.fonts.monospace}", monospace; font-size: ${style.codeFontSizePt}pt; white-space: pre-wrap; break-inside: avoid; }
    .math-display { text-align: center; margin: 10pt 0; direction: ltr; }
    .footnotes { margin-top: 20pt; padding-top: 8pt; border-top: 0.75pt solid #94a3b8; font-family: "${style.fonts.footnote}", ${fontStack}; font-size: ${style.citations.footnoteFontSizePt}pt; line-height: ${style.citations.footnoteLineSpacing}; }
    .footnotes p { text-indent: 0; margin-bottom: 3pt; }
    .bib-section { break-before: page; page-break-before: always; }
    .bib-entry { padding-inline-start: ${style.citations.hangingIndentMm}mm; text-indent: -${style.citations.hangingIndentMm}mm; margin-bottom: 5pt; }
    .bib-latin { text-align: left; font-family: "${style.fonts.latinFallback || 'Times New Roman'}", serif; font-size: ${Math.min(12, style.body.fontSizePt)}pt; }
    .en-page { break-before: page; page-break-before: always; font-family: "${style.fonts.latinFallback || 'Times New Roman'}", serif; font-size: 12pt; text-align: justify; }
    .en-cover { text-align: center; padding-top: 30mm; }
    .en-cover p { text-indent: 0; }
  </style>
</head>
<body>
  ${bismillahHtml}
  ${coverHtml}
  ${frontMatterSections.join('\n')}
  <main class="main-body">
    ${bodyHtml}
  </main>
  ${bibHtml}
  ${englishBackHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    iframe.remove();
    tempObjectUrls.forEach((u) => URL.revokeObjectURL(u));
    throw new Error('امکان باز کردن موتور خروجی PDF مرورگر وجود ندارد.');
  }

  iframeDoc.open();
  iframeDoc.write(printHtml);
  iframeDoc.close();

  await new Promise<void>((resolve) => {
    const win = iframe.contentWindow!;
    const triggerPrint = async () => {
      try {
        if (win.document.fonts) {
          await win.document.fonts.ready;
        }
      } catch {
        // ignore font ready errors
      }
      setTimeout(() => {
        win.focus();
        win.print();
        setTimeout(() => {
          iframe.remove();
          tempObjectUrls.forEach((u) => URL.revokeObjectURL(u));
          resolve();
        }, 1200);
      }, 250);
    };

    if (iframeDoc.readyState === 'complete') {
      triggerPrint();
    } else {
      iframe.onload = () => triggerPrint();
    }
  });
}
