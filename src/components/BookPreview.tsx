import React, { useEffect, useMemo, useState } from 'react';
import MarkdownIt from 'markdown-it';
import footnotePlugin from 'markdown-it-footnote';
import type { BookProject } from '../types/book';
import type { MediaAsset } from '../storage/db';
import { getMediaObjectUrl } from '../services/mediaVault';
import { formatBibliographyEntry, processCitationsInMarkdown } from '../engine/citations';
import { normalizeTextSegment } from '../engine/orthography';
import { renderMathInHtml } from '../engine/mathAndFrontmatter';

interface BookPreviewProps {
  project: BookProject;
  mediaAssets: MediaAsset[];
}

export const BookPreview: React.FC<BookPreviewProps> = ({ project, mediaAssets }) => {
  const { style, cover, frontMatter } = project;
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

  const { html, bibliographyHtml } = useMemo(() => {
    const md = new MarkdownIt({ html: true, linkify: false }).use(footnotePlugin);

    const rawBody = project.markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
    const { processedMarkdown, citedEntries } = processCitationsInMarkdown(
      rawBody,
      project.bibtex,
      style.citations.style,
      style.numerals
    );

    const withBreaks = processedMarkdown.replace(
      /(?:<!--\s*pagebreak\s*-->|\\pagebreak)/gi,
      '\n<div class="pagebreak-marker"><span>شکست صفحه (Page Break)</span></div>\n'
    );

    let rendered = renderMathInHtml(md.render(withBreaks));

    for (const [path, url] of Object.entries(resolvedUrls)) {
      rendered = rendered.split(`src="${path}"`).join(`src="${url}"`);
    }

    const bibItems = citedEntries
      .map(
        (entry, idx) =>
          `<p style="padding-inline-start:${style.citations.hangingIndentMm}mm;text-indent:-${style.citations.hangingIndentMm}mm;">${normalizeTextSegment(
            formatBibliographyEntry(entry, style.citations.style, idx, style.numerals),
            style
          )}</p>`
      )
      .join('');

    const bibSection =
      citedEntries.length > 0
        ? `<div class="pagebreak-marker"><span>بخش منابع</span></div><h1>${style.citations.bibliographyHeading}</h1>${bibItems}`
        : '';

    return { html: rendered, bibliographyHtml: bibSection };
  }, [project.markdown, project.bibtex, style, resolvedUrls]);

  const coverUrl = cover.coverImagePath ? resolvedUrls[cover.coverImagePath] : null;
  const paddingTop = `${Math.round(style.page.marginsMm.top * 1.4)}px`;
  const paddingBottom = `${Math.round(style.page.marginsMm.bottom * 1.4)}px`;
  const paddingInner = `${Math.round(style.page.marginsMm.inner * 1.4)}px`;
  const paddingOuter = `${Math.round(style.page.marginsMm.outer * 1.4)}px`;

  const hasFrontMatter = Boolean(
    frontMatter?.copyrightText?.trim() ||
      frontMatter?.dedication?.trim() ||
      frontMatter?.abstract?.trim()
  );

  return (
    <div className="preview-pane">
      {cover.enabled && (
        <div
          className="book-sheet cover-sheet"
          dir={style.direction}
          style={{ fontFamily: `"${style.fonts.heading}", "${style.fonts.body}", sans-serif` }}
        >
          {coverUrl && (
            <img
              src={coverUrl}
              alt="جلد کتاب"
              style={{ maxHeight: 240, marginBottom: 24, borderRadius: 4 }}
            />
          )}
          <h1 style={{ fontSize: '28pt', margin: '0 0 12px' }}>{cover.title || project.name}</h1>
          {cover.subtitle && (
            <p style={{ fontSize: '15pt', color: '#475569', margin: '0 0 36px' }}>
              {cover.subtitle}
            </p>
          )}
          {cover.author && (
            <p style={{ fontSize: '14pt', fontWeight: 700, margin: '24px 0 8px' }}>
              {cover.author}
            </p>
          )}
          {(cover.publisher || cover.year) && (
            <p style={{ fontSize: '11pt', color: '#64748b', marginTop: 32 }}>
              {[cover.publisher, cover.year].filter(Boolean).join(' — ')}
            </p>
          )}
        </div>
      )}

      {hasFrontMatter && (
        <div
          className="book-sheet"
          dir={style.direction}
          style={{
            fontFamily: `"${style.fonts.body}", "Vazirmatn", serif`,
            fontSize: `${Math.max(10, style.body.fontSizePt - 1)}pt`,
            lineHeight: style.body.lineSpacing,
            paddingTop,
            paddingBottom,
            paddingInlineStart: paddingInner,
            paddingInlineEnd: paddingOuter,
          }}
        >
          {frontMatter?.copyrightText?.trim() && (
            <div style={{ marginBottom: 20, color: '#475569', whiteSpace: 'pre-line' }}>
              {frontMatter.copyrightText}
            </div>
          )}
          {frontMatter?.dedication?.trim() && (
            <div
              style={{
                textAlign: 'center',
                fontStyle: 'italic',
                margin: '32px 0',
                fontSize: `${style.body.fontSizePt + 1}pt`,
              }}
            >
              {frontMatter.dedication}
            </div>
          )}
          {frontMatter?.abstract?.trim() && (
            <div>
              <h2 style={{ textAlign: 'center', marginBottom: 10 }}>
                {style.language === 'fa' ? 'چکیده' : 'Abstract'}
              </h2>
              <p style={{ textAlign: 'justify' }}>{frontMatter.abstract}</p>
              {frontMatter.keywords?.trim() && (
                <p>
                  <strong>{style.language === 'fa' ? 'کلیدواژه‌ها: ' : 'Keywords: '}</strong>
                  {frontMatter.keywords}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div
        className="book-sheet preview-content"
        dir={style.direction}
        style={{
          fontFamily: `"${style.fonts.body}", "Vazirmatn", serif`,
          fontSize: `${style.body.fontSizePt}pt`,
          lineHeight: style.body.lineSpacing,
          textAlign: style.body.alignment === 'both' ? 'justify' : style.body.alignment,
          paddingTop,
          paddingBottom,
          paddingInlineStart: paddingInner,
          paddingInlineEnd: paddingOuter,
        }}
        dangerouslySetInnerHTML={{ __html: html + bibliographyHtml }}
      />
    </div>
  );
};
