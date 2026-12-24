import MarkdownIt from 'markdown-it';
import footnotePlugin from 'markdown-it-footnote';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  HeadingLevel,
  ImageRun,
  NumberFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  SectionType,
  ShadingType,
  SimpleField,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TabStopType,
  TextRun,
  UnderlineType,
  WidthType,
  type ISectionOptions,
  type ParagraphChild,
} from 'docx';
import type {
  Alignment,
  BookProject,
  BookStyleConfig,
  FontAsset,
  HeadingLevelSpec,
  PageNumberFormat,
} from '../types/book';
import type { MediaAsset, ReferenceTemplateAsset } from '../storage/db';
import { formatNumber, normalizeTextSegment } from './orthography';
import { formatBibliographyEntry, isLatinBibEntry, processCitationsInMarkdown } from './citations';
import { postProcessDocxBlob } from './docxPostProcessor';
import { latexToDocxMath } from './mathToOmml';
import { extractEditorialBlocks, parseAbbreviations } from './editorialBlocks';
import {
  extractMultiParagraphFootnotes,
  resolveTableCaptionsAndCrossRefs,
  type ParsedFootnote,
  type TableCaptionMeta,
} from './crossRefs';
import { parseMarkdownDocument } from './markdownDocumentParser';

type MdToken = ReturnType<MarkdownIt['parse']>[number];

const mmToTwips = (mm: number): number => Math.round(mm * 56.6929133858);
const ptToTwips = (pt: number): number => Math.round(pt * 20);
const ptToHalfPoints = (pt: number): number => Math.round(pt * 2);
const mmToPixels96Dpi = (mm: number): number => Math.round((mm / 25.4) * 96);

const BARE_CHAPTER_RE =
  /^فصل\s+(?:اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم|سیزدهم|چهاردهم|پانزدهم|شانزدهم|هفدهم|هجدهم|نوزدهم|بیستم|\d+|[۰-۹]+)$/;

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
} as const;

const NO_CELL_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
} as const;

function mapAlignment(alignment: Alignment, isRtl: boolean) {
  switch (alignment) {
    case 'left':
      return isRtl ? AlignmentType.END : AlignmentType.START;
    case 'right':
      return isRtl ? AlignmentType.START : AlignmentType.END;
    case 'center':
      return AlignmentType.CENTER;
    case 'both':
    default:
      return AlignmentType.BOTH;
  }
}

function mapPageNumberFormat(fmt: PageNumberFormat) {
  switch (fmt) {
    case 'lowerRoman':
      return NumberFormat.LOWER_ROMAN;
    case 'upperRoman':
      return NumberFormat.UPPER_ROMAN;
    case 'persianAlpha':
      return NumberFormat.ARABIC_ABJAD;
    case 'decimal':
    default:
      return NumberFormat.DECIMAL;
  }
}

function makeFontSpec(family: string) {
  return {
    name: family,
    ascii: family,
    hAnsi: family,
    eastAsia: family,
    cs: family,
  };
}

function detectImageType(mimeType: string): 'png' | 'jpg' | 'gif' | 'bmp' {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('gif')) return 'gif';
  if (mimeType.includes('bmp')) return 'bmp';
  return 'jpg';
}

function isPredominantlyLatin(text: string): boolean {
  const persianCount = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinCount = (text.match(/[A-Za-z]/g) ?? []).length;
  if (latinCount >= 2 && persianCount === 0) return true;
  if (latinCount >= 24 && latinCount > persianCount * 4) return true;
  return false;
}

function protectMathExpressions(markdown: string): {
  protectedMarkdown: string;
  mathMap: Map<string, { expr: string; display: boolean }>;
} {
  const mathMap = new Map<string, { expr: string; display: boolean }>();
  let idx = 0;

  const parts = markdown.split(/(^```[\s\S]*?^```)/gm);
  const processedParts = parts.map((part) => {
    if (part.startsWith('```')) return part;

    let out = part.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
      const token = `MDBOOKMATHDISPLAY${idx++}END`;
      mathMap.set(token, { expr: expr.trim(), display: true });
      return token;
    });

    out = out.replace(/(?<!\$)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\$)/g, (_m, expr: string) => {
      const token = `MDBOOKMATHINLINE${idx++}END`;
      mathMap.set(token, { expr: expr.trim(), display: false });
      return token;
    });

    return out;
  });

  return {
    protectedMarkdown: processedParts.join(''),
    mathMap,
  };
}

function createTextRun(
  text: string,
  style: BookStyleConfig,
  opts?: {
    fontFamily?: string;
    sizePt?: number;
    bold?: boolean;
    italics?: boolean;
    color?: string;
    underline?: boolean;
    isCode?: boolean;
    forceLtr?: boolean;
  }
): TextRun {
  const isRtl = style.direction === 'rtl';
  const forceLtr = Boolean(opts?.isCode || opts?.forceLtr);
  const fontFamily = opts?.fontFamily ?? (opts?.isCode ? style.fonts.monospace : style.fonts.body);
  const processed = forceLtr ? text : normalizeTextSegment(text, style);

  return new TextRun({
    text: processed,
    font: makeFontSpec(fontFamily),
    size: ptToHalfPoints(opts?.sizePt ?? style.body.fontSizePt),
    bold: opts?.bold,
    italics: opts?.italics,
    color: opts?.color,
    underline: opts?.underline ? { type: UnderlineType.SINGLE } : undefined,
    rightToLeft: forceLtr ? false : isRtl,
  });
}

function createBidiTextRuns(
  text: string,
  style: BookStyleConfig,
  opts?: {
    fontFamily?: string;
    sizePt?: number;
    bold?: boolean;
    italics?: boolean;
    color?: string;
    underline?: boolean;
    forceLtr?: boolean;
  }
): TextRun[] {
  if (opts?.forceLtr) {
    return [createTextRun(text, style, opts)];
  }

  const isRtl = style.direction === 'rtl';
  const latinFont = style.fonts.latinFallback;

  if (!isRtl || !latinFont) {
    return [createTextRun(text, style, opts)];
  }

  // Keep emails (`aref@startuplab.site`), `@handles`, URLs, `&` (`AT&T`), and apostrophes (`Can't`, `Man's`) intact as LTR runs
  const segments = text.split(
    /(@?[A-Za-z][A-Za-z0-9._:/+@&'\u2019-]*(?:\s+[A-Za-z0-9._:/+@&'\u2019-]+)*)/g
  );
  const runs: TextRun[] = [];
  const latinSizePt =
    style.body.fontSizePt >= 13.5 && !opts?.sizePt
      ? Math.max(12, style.body.fontSizePt - 2)
      : opts?.sizePt;

  for (const seg of segments) {
    if (!seg) continue;
    const isLatinSegment = /^@?[A-Za-z]/.test(seg);
    if (isLatinSegment) {
      runs.push(
        createTextRun(seg, style, {
          ...opts,
          sizePt: latinSizePt,
          fontFamily: latinFont,
          forceLtr: true,
        })
      );
    } else {
      runs.push(createTextRun(seg, style, opts));
    }
  }

  return runs;
}

function createCodeLineRuns(line: string, style: BookStyleConfig): TextRun[] {
  if (!/[\u0600-\u06FF]/.test(line)) {
    return [
      createTextRun(line || ' ', style, {
        fontFamily: style.fonts.monospace,
        sizePt: style.codeFontSizePt,
        isCode: true,
      }),
    ];
  }

  const parts = line.split(/([\u0600-\u06FF][\u0600-\u06FF\u200C\s،؛؟.!0-9۰-۹]*)/g);
  const runs: TextRun[] = [];
  for (const part of parts) {
    if (!part) continue;
    const isPersian = /[\u0600-\u06FF]/.test(part);
    if (isPersian) {
      runs.push(
        new TextRun({
          text: part,
          font: makeFontSpec(style.fonts.body),
          size: ptToHalfPoints(style.codeFontSizePt),
          rightToLeft: true,
        })
      );
    } else {
      runs.push(
        createTextRun(part, style, {
          fontFamily: style.fonts.monospace,
          sizePt: style.codeFontSizePt,
          isCode: true,
        })
      );
    }
  }
  return runs;
}

function parseInlineRuns(
  tokens: MdToken[],
  style: BookStyleConfig,
  footnotesByLabel: Map<string, ParsedFootnote>,
  mathMap: Map<string, { expr: string; display: boolean }>,
  baseOpts?: {
    fontFamily?: string;
    sizePt?: number;
    bold?: boolean;
    italics?: boolean;
    color?: string;
    forceLtr?: boolean;
  }
): ParagraphChild[] {
  const runs: ParagraphChild[] = [];
  let bold = baseOpts?.bold ?? false;
  let italics = baseOpts?.italics ?? false;
  let activeLinkHref: string | null = null;
  let linkChildren: TextRun[] = [];

  const pushTextRuns = (newRuns: TextRun[]) => {
    if (activeLinkHref !== null) {
      linkChildren.push(...newRuns);
    } else {
      runs.push(...newRuns);
    }
  };

  const findPrevText = (idx: number): string => {
    for (let k = idx - 1; k >= 0; k--) {
      if (tokens[k].type === 'text' && tokens[k].content.trim()) return tokens[k].content;
    }
    return '';
  };
  const findNextText = (idx: number): string => {
    for (let k = idx + 1; k < tokens.length; k++) {
      if (tokens[k].type === 'text' && tokens[k].content.trim()) return tokens[k].content;
    }
    return '';
  };

  for (let tIdx = 0; tIdx < tokens.length; tIdx++) {
    const token = tokens[tIdx];
    if (token.type === 'link_open') {
      activeLinkHref = token.attrGet('href') || '';
      linkChildren = [];
    } else if (token.type === 'link_close') {
      if (activeLinkHref) {
        runs.push(
          new ExternalHyperlink({
            link: activeLinkHref,
            children:
              linkChildren.length > 0
                ? linkChildren
                : [
                    createTextRun(activeLinkHref, style, {
                      color: '2563EB',
                      underline: true,
                      forceLtr: true,
                    }),
                  ],
          })
        );
      } else {
        runs.push(...linkChildren);
      }
      activeLinkHref = null;
      linkChildren = [];
    } else if (token.type === 'strong_open') {
      bold = true;
    } else if (token.type === 'strong_close') {
      bold = baseOpts?.bold ?? false;
    } else if (token.type === 'em_open') {
      italics = true;
    } else if (token.type === 'em_close') {
      italics = baseOpts?.italics ?? false;
    } else if (token.type === 'code_inline') {
      pushTextRuns([
        createTextRun(token.content, style, {
          fontFamily: style.fonts.monospace,
          sizePt: style.codeFontSizePt,
          isCode: true,
          color: activeLinkHref ? '2563EB' : baseOpts?.color,
        }),
      ]);
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      pushTextRuns([new TextRun({ break: 1 })]);
    } else if (token.type === 'text') {
      if (/^\s+$/.test(token.content)) {
        const prev = findPrevText(tIdx);
        const next = findNextText(tIdx);
        const betweenLatin = /[A-Za-z0-9]$/.test(prev.trim()) && /^[A-Za-z0-9]/.test(next.trim());
        pushTextRuns([
          createTextRun(token.content, style, {
            fontFamily: betweenLatin
              ? style.fonts.latinFallback || baseOpts?.fontFamily
              : baseOpts?.fontFamily,
            sizePt: baseOpts?.sizePt,
            bold,
            italics,
            color: activeLinkHref ? '2563EB' : baseOpts?.color,
            forceLtr: baseOpts?.forceLtr || betweenLatin,
          }),
        ]);
        continue;
      }

      const parts = token.content.split(
        /(\[\^[^\]]+\]|MDBOOKMATH(?:DISPLAY|INLINE)\d+END)/g
      );
      for (const part of parts) {
        if (!part) continue;
        const fnMatch = part.match(/^\[\^([^\]]+)\]$/);
        if (fnMatch) {
          const fn = footnotesByLabel.get(fnMatch[1].trim());
          if (fn && activeLinkHref === null) {
            runs.push(new FootnoteReferenceRun(fn.id));
            continue;
          }
        }
        if (mathMap.has(part) && activeLinkHref === null) {
          runs.push(latexToDocxMath(mathMap.get(part)!.expr));
          continue;
        }
        pushTextRuns(
          createBidiTextRuns(part, style, {
            fontFamily: baseOpts?.fontFamily,
            sizePt: baseOpts?.sizePt,
            bold,
            italics,
            color: activeLinkHref ? '2563EB' : baseOpts?.color,
            underline: Boolean(activeLinkHref),
            forceLtr: baseOpts?.forceLtr,
          })
        );
      }
    }
  }

  return runs;
}

function buildListTitleAndColumnHeader(
  listTitle: string,
  style: BookStyleConfig,
  isThesis: boolean,
  contentWidthTwips: number
): Paragraph[] {
  const isRtl = style.direction === 'rtl';
  const titlePara = new Paragraph({
    bidirectional: isRtl,
    alignment: AlignmentType.CENTER,
    keepNext: true,
    indent: { left: 0, right: 0, firstLine: 0 },
    spacing: { before: ptToTwips(16), after: ptToTwips(14) },
    children: [
      createTextRun(listTitle, style, {
        fontFamily: style.fonts.heading,
        sizePt: isThesis ? 14 : Math.min(18, style.headings.h1.fontSizePt),
        bold: true,
        color: '000000',
      }),
    ],
  });

  if (!isThesis || style.language !== 'fa') {
    return [titlePara];
  }

  const colHeaderPara = new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    indent: { left: 0, right: 0, firstLine: 0 },
    spacing: { before: ptToTwips(4), after: ptToTwips(10) },
    tabStops: [
      {
        type: TabStopType.RIGHT,
        position: contentWidthTwips,
      },
    ],
    children: [
      createTextRun('عنوان', style, {
        fontFamily: style.fonts.heading,
        sizePt: 14,
        bold: true,
        color: '000000',
      }),
      new TextRun({ text: '\t' }),
      createTextRun('صفحه', style, {
        fontFamily: style.fonts.heading,
        sizePt: 14,
        bold: true,
        color: '000000',
      }),
    ],
  });

  return [titlePara, colHeaderPara];
}

function buildHeadingParagraphs(
  level: 1 | 2 | 3 | 4,
  inlineToken: MdToken | undefined,
  style: BookStyleConfig,
  footnotesByLabel: Map<string, ParsedFootnote>,
  mathMap: Map<string, { expr: string; display: boolean }>,
  counters: number[],
  isFirstChapter: boolean,
  suppressPageBreak: boolean,
  combinedChapterSubtitle?: string
): Paragraph[] {
  const key = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4';
  const spec: HeadingLevelSpec = style.headings[key];
  const headingColor = (spec.colorHex || '000000').replace(/^#/, '');
  const isRtl = style.direction === 'rtl';

  const headingEnum =
    level === 1
      ? HeadingLevel.HEADING_1
      : level === 2
        ? HeadingLevel.HEADING_2
        : level === 3
          ? HeadingLevel.HEADING_3
          : HeadingLevel.HEADING_4;

  counters[level - 1] = (counters[level - 1] ?? 0) + 1;
  for (let i = level; i < 4; i++) {
    counters[i] = 0;
  }

  const rawText = inlineToken?.content?.trim() ?? '';
  const isBookChapterH2 =
    level === 2 && !style.editorial.chapterTitleOnSeparatePage && BARE_CHAPTER_RE.test(rawText);
  const shouldBreak =
    !suppressPageBreak &&
    (level === 1
      ? (spec.pageBreakBefore || style.editorial.chapterStartsOnNewPage) && !isFirstChapter
      : spec.pageBreakBefore || isBookChapterH2);

  if (level === 1 && style.editorial.chapterTitleOnSeparatePage) {
    const colonIdx = rawText.search(/[:：]/);
    const topSpaceTwips = mmToTwips(Math.max(20, 100 - style.page.marginsMm.top));

    if (colonIdx !== -1 || combinedChapterSubtitle) {
      const partLabel = colonIdx !== -1 ? rawText.slice(0, colonIdx).trim() : rawText;
      const partTitle =
        colonIdx !== -1 ? rawText.slice(colonIdx + 1).trim() : combinedChapterSubtitle!.trim();

      return [
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          pageBreakBefore: shouldBreak,
          keepNext: true,
          indent: { left: 0, right: 0, firstLine: 0 },
          spacing: {
            before: topSpaceTwips,
            after: ptToTwips(24),
            line: 360,
          },
          children: [
            createTextRun(partLabel, style, {
              fontFamily: style.fonts.heading,
              sizePt: 18,
              bold: true,
              color: headingColor,
            }),
            new TextRun({ break: 1 }),
            createTextRun(partTitle, style, {
              fontFamily: style.fonts.heading,
              sizePt: 22,
              bold: true,
              color: headingColor,
            }),
          ],
        }),
        new Paragraph({ children: [new PageBreak()] }),
      ];
    }

    return [
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        pageBreakBefore: shouldBreak,
        indent: { left: 0, right: 0, firstLine: 0 },
        spacing: {
          before: topSpaceTwips,
          after: ptToTwips(spec.spaceAfterPt),
        },
        children: parseInlineRuns(inlineToken?.children ?? [], style, footnotesByLabel, mathMap, {
          fontFamily: style.fonts.heading,
          sizePt: 22,
          bold: true,
          color: headingColor,
        }),
      }),
      new Paragraph({ children: [new PageBreak()] }),
    ];
  }

  // Book chapter heading with combined subtitle (`فصل اول` + line break + `مقدمه‌ای بر پارادوکس رفاه`)
  // keeps both lines in the same Heading paragraph so Word's TOC shows the full chapter title.
  if (combinedChapterSubtitle && (level === 1 || level === 2)) {
    return [
      new Paragraph({
        heading: headingEnum,
        bidirectional: isRtl,
        alignment: mapAlignment(spec.alignment, isRtl),
        pageBreakBefore: shouldBreak,
        keepNext: spec.keepNext,
        keepLines: spec.keepLines,
        indent: { left: 0, right: 0, firstLine: 0 },
        spacing: {
          before: ptToTwips(spec.spaceBeforePt),
          after: ptToTwips(spec.spaceAfterPt),
          line: Math.round(style.body.lineSpacing * 240),
        },
        children: [
          ...parseInlineRuns(inlineToken?.children ?? [], style, footnotesByLabel, mathMap, {
            fontFamily: style.fonts.heading,
            sizePt: spec.fontSizePt,
            bold: spec.bold,
            italics: spec.italic,
            color: headingColor,
          }),
          createTextRun(': ', style, {
            fontFamily: style.fonts.heading,
            sizePt: spec.fontSizePt,
            bold: spec.bold,
            color: headingColor,
          }),
          new TextRun({ break: 1 }),
          ...createBidiTextRuns(combinedChapterSubtitle.trim(), style, {
            fontFamily: style.fonts.heading,
            sizePt: Math.max(14, spec.fontSizePt - 2),
            bold: spec.bold,
            italics: spec.italic,
            color: headingColor,
          }),
        ],
      }),
    ];
  }

  const prefixRuns: ParagraphChild[] = [];
  if (style.editorial.autoNumberHeadings) {
    const activeNums = counters.slice(0, level).map((n) => formatNumber(n, style.numerals));
    const sep = style.language === 'fa' ? '-' : '.';
    const prefix = `${activeNums.join(sep)}. `;
    prefixRuns.push(
      createTextRun(prefix, style, {
        fontFamily: style.fonts.heading,
        sizePt: spec.fontSizePt,
        bold: spec.bold,
        italics: spec.italic,
        color: headingColor,
      })
    );
  }

  const contentRuns = parseInlineRuns(inlineToken?.children ?? [], style, footnotesByLabel, mathMap, {
    fontFamily: style.fonts.heading,
    sizePt: spec.fontSizePt,
    bold: spec.bold,
    italics: spec.italic,
    color: headingColor,
  });

  return [
    new Paragraph({
      heading: headingEnum,
      bidirectional: isRtl,
      alignment: mapAlignment(spec.alignment, isRtl),
      pageBreakBefore: shouldBreak,
      keepNext: spec.keepNext,
      keepLines: spec.keepLines,
      indent: { left: 0, right: 0, firstLine: 0 },
      spacing: {
        before: ptToTwips(spec.spaceBeforePt),
        after: ptToTwips(spec.spaceAfterPt),
        line: Math.round(style.body.lineSpacing * 240),
      },
      children: [...prefixRuns, ...contentRuns],
    }),
  ];
}

function buildHeaderFooter(
  style: BookStyleConfig,
  title: string,
  author: string,
  kind: 'even' | 'odd'
): { header?: Header; footer?: Footer } {
  const isRtl = style.direction === 'rtl';
  const hf = style.headerFooter;
  let header: Header | undefined;
  let footer: Footer | undefined;

  if (hf.showRunningHeader) {
    const mode = kind === 'even' ? hf.evenHeaderText : hf.oddHeaderText;
    const children: ParagraphChild[] = [];

    if (mode === 'chapterTitle') {
      children.push(new SimpleField('STYLEREF "Heading 1"'));
    } else {
      let headerText = '';
      if (mode === 'bookTitle') headerText = title;
      else if (mode === 'author') headerText = author;
      else if (mode === 'custom') headerText = hf.customHeaderText || '';

      if (headerText) {
        children.push(
          createTextRun(headerText, style, {
            sizePt: Math.max(8.5, style.body.fontSizePt - 2),
            color: '64748B',
          })
        );
      }
    }

    if (hf.showPageNumbers && hf.pageNumberPosition === 'headerOuter') {
      children.push(new TextRun({ text: '   |   ', size: ptToHalfPoints(9), color: '94A3B8' }));
      children.push(
        new TextRun({
          children: [PageNumber.CURRENT],
          font: makeFontSpec(style.fonts.body),
          size: ptToHalfPoints(9.5),
        })
      );
    }

    if (children.length > 0) {
      header = new Header({
        children: [
          new Paragraph({
            bidirectional: isRtl,
            alignment: kind === 'even' ? AlignmentType.END : AlignmentType.START,
            border: {
              bottom: { color: 'CBD5E1', space: 4, style: BorderStyle.SINGLE, size: 4 },
            },
            children,
          }),
        ],
      });
    }
  }

  if (hf.showPageNumbers && hf.pageNumberPosition !== 'headerOuter') {
    const isOuter = hf.pageNumberPosition === 'footerOuter';
    const align =
      hf.pageNumberPosition === 'footerCenter'
        ? AlignmentType.CENTER
        : kind === 'even'
          ? AlignmentType.END
          : AlignmentType.START;

    footer = new Footer({
      children: [
        new Paragraph({
          bidirectional: isRtl,
          alignment: align,
          border: isOuter
            ? {
                top: { color: '7F7F7F', space: 2, style: BorderStyle.SINGLE, size: 4 },
              }
            : undefined,
          children: [
            new TextRun({
              children: [PageNumber.CURRENT],
              font: makeFontSpec(style.fonts.body),
              size: ptToHalfPoints(Math.max(9.5, style.body.fontSizePt - 1.5)),
              color: '334155',
            }),
          ],
        }),
      ],
    });
  }

  return { header, footer };
}

function buildSeqCaptionChildren(
  kind: 'table' | 'figure' | 'chart',
  style: BookStyleConfig,
  chapterCount: number,
  fallbackNumber: number,
  captionText?: string,
  isThesis = false
): ParagraphChild[] {
  const isFa = style.language === 'fa';
  const seqIdentifier =
    kind === 'table'
      ? isFa
        ? 'جدول'
        : 'Table'
      : kind === 'chart'
        ? isFa
          ? 'نمودار'
          : 'Chart'
        : isFa
          ? 'شکل'
          : 'Figure';

  const chapterPrefixed = Boolean(style.editorial.chapterPrefixedCaptions && chapterCount > 0);
  const seqInstruction = chapterPrefixed
    ? `SEQ ${seqIdentifier} \\* ARABIC \\s 1`
    : `SEQ ${seqIdentifier} \\* ARABIC`;

  // In books: bold accent-colored label (`شکل ۱:`) + lighter regular-weight slate description.
  // In theses: strict all-black bold caption per university guideline.
  const labelColor = isThesis
    ? '000000'
    : (style.headings.h4.colorHex || '0F4761').replace(/^#/, '');
  const descColor = isThesis ? '000000' : '334155';

  const children: ParagraphChild[] = [
    createTextRun(`${seqIdentifier} `, style, {
      fontFamily: style.fonts.caption,
      sizePt: style.captionFontSizePt,
      bold: true,
      color: labelColor,
    }),
  ];

  if (chapterPrefixed) {
    children.push(
      createTextRun(
        `${formatNumber(chapterCount, style.numerals)}-${isFa ? '\u200F' : ''}`,
        style,
        {
          fontFamily: style.fonts.caption,
          sizePt: style.captionFontSizePt,
          bold: true,
          color: labelColor,
        }
      )
    );
  }

  children.push(new SimpleField(seqInstruction, formatNumber(fallbackNumber, style.numerals)));

  if (captionText?.trim()) {
    children.push(
      createTextRun(': ', style, {
        fontFamily: style.fonts.caption,
        sizePt: style.captionFontSizePt,
        bold: true,
        color: labelColor,
      }),
      ...createBidiTextRuns(captionText.trim(), style, {
        fontFamily: style.fonts.caption,
        sizePt: style.captionFontSizePt,
        bold: isThesis && isFa,
        italics: !isFa && kind !== 'table',
        color: descColor,
      })
    );
  }

  return children;
}

function buildSignatureParagraph(
  signatureMedia: MediaAsset | undefined,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType]
): Paragraph | null {
  if (!signatureMedia) return null;
  const aspect =
    signatureMedia.height > 0 ? signatureMedia.width / signatureMedia.height : 2.2;
  const w = mmToPixels96Dpi(42);
  const h = Math.max(24, Math.round(w / aspect));
  return new Paragraph({
    alignment,
    spacing: { before: ptToTwips(16), after: ptToTwips(4) },
    children: [
      new ImageRun({
        data: new Uint8Array(signatureMedia.buffer),
        transformation: { width: w, height: h },
        type: detectImageType(signatureMedia.mimeType),
      }),
    ],
  });
}

export interface CompileOptions {
  includeToc?: boolean;
  uploadedFonts?: FontAsset[];
  referenceTemplate?: ReferenceTemplateAsset | null;
}

export async function compileProjectToDocx(
  project: BookProject,
  mediaAssets: MediaAsset[],
  options: CompileOptions = { includeToc: true }
): Promise<Blob> {
  const { style } = project;
  const isRtl = style.direction === 'rtl';
  const mediaMap = new Map(mediaAssets.map((m) => [m.path, m]));
  const tableStyleVariant = style.tableStyle ?? 'grid';

  const parsedDoc = parseMarkdownDocument(project, options.includeToc ?? true);
  const { cover, frontMatter, thesis, includeToc, lotMode, lofMode, locMode } = parsedDoc;

  const combinedReferences = [project.bibtex?.trim(), parsedDoc.embeddedReferences?.trim()]
    .filter(Boolean)
    .join('\n\n');

  const { markdownWithTokens, blocks: editorialBlocks } = extractEditorialBlocks(
    parsedDoc.bodyMarkdown
  );
  const {
    markdown: crossRefMarkdown,
    tableCaptionsById,
    tableNotesById,
  } = resolveTableCaptionsAndCrossRefs(markdownWithTokens, style);
  const { processedMarkdown, citedEntries } = processCitationsInMarkdown(
    crossRefMarkdown,
    combinedReferences,
    style.citations.style,
    style.numerals
  );
  const { bodyMarkdown, footnotesByLabel } = extractMultiParagraphFootnotes(processedMarkdown);

  const { protectedMarkdown, mathMap } = protectMathExpressions(bodyMarkdown);

  const md = new MarkdownIt({ html: true, linkify: false, typographer: false }).use(footnotePlugin);
  const tokens = md.parse(protectedMarkdown, {});

  const splitOnOddChapter = parsedDoc.oddPageChapters ?? style.editorial.chapterStartsOnOddPage;
  const chapterChunks: Array<Array<Paragraph | Table>> = [[]];
  let currentChunk = chapterChunks[0];
  let lastWasManualPageBreak = false;

  const pushManualPageBreak = () => {
    if (lastWasManualPageBreak || currentChunk.length === 0) return;
    currentChunk.push(new Paragraph({ children: [new PageBreak()] }));
    lastWasManualPageBreak = true;
  };

  const popRedundantPageBreak = () => {
    if (lastWasManualPageBreak && currentChunk.length > 0) {
      currentChunk.pop();
      lastWasManualPageBreak = false;
    }
  };

  const headingCounters: number[] = [0, 0, 0, 0];
  let chapterCount = 0;
  let figureCount = 0;
  let chartCount = 0;
  let tableCount = 0;
  let chapterFigureCount = 0;
  let chapterChartCount = 0;
  let chapterTableCount = 0;
  let justAfterHeading = false;
  let pendingTableCaptionMeta: TableCaptionMeta | undefined;

  const contentWidthMm = Math.max(
    60,
    style.page.widthMm - style.page.marginsMm.inner - style.page.marginsMm.outer
  );
  const contentWidthTwips = mmToTwips(contentWidthMm);
  const maxImgWidthPx = mmToPixels96Dpi(contentWidthMm * 0.92);

  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];

    if (token.type === 'html_block') {
      const tcapMatch = token.content.match(/<!--\s*(MDBOOK_TCAP_\d+)\s*-->/);
      if (tcapMatch && tableCaptionsById.has(tcapMatch[1])) {
        pendingTableCaptionMeta = tableCaptionsById.get(tcapMatch[1])!;
        i += 1;
        continue;
      }

      const tnoteMatch = token.content.match(/<!--\s*(MDBOOK_TNOTE_\d+)\s*-->/);
      if (tnoteMatch && tableNotesById.has(tnoteMatch[1])) {
        const noteText = tableNotesById.get(tnoteMatch[1])!;
        const noteIsLatin = isPredominantlyLatin(noteText);
        currentChunk.push(
          new Paragraph({
            bidirectional: !noteIsLatin && isRtl,
            alignment: noteIsLatin ? AlignmentType.LEFT : mapAlignment('right', isRtl),
            indent: { firstLine: 0 },
            spacing: { before: ptToTwips(4), after: ptToTwips(16), line: 240 },
            children: noteIsLatin
              ? [
                  createTextRun(noteText, style, {
                    fontFamily: style.fonts.latinFallback || 'Times New Roman',
                    sizePt: style.citations.footnoteFontSizePt,
                    forceLtr: true,
                  }),
                ]
              : createBidiTextRuns(noteText, style, {
                  fontFamily: style.fonts.footnote,
                  sizePt: style.citations.footnoteFontSizePt,
                }),
          })
        );
        lastWasManualPageBreak = false;
        i += 1;
        continue;
      }

      const blockMatch = token.content.match(/<!--\s*(MDBOOK_BLOCK_\d+)\s*-->/);
      if (blockMatch && editorialBlocks.has(blockMatch[1])) {
        const blk = editorialBlocks.get(blockMatch[1])!;
        if (blk.kind === 'part') {
          popRedundantPageBreak();
          const partLabel = blk.title || (style.language === 'fa' ? 'بخش' : 'Part');
          const cleanPartBody = blk.body.replace(/^#+\s*/m, '').trim();
          currentChunk.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_1,
              bidirectional: isRtl,
              alignment: AlignmentType.CENTER,
              pageBreakBefore: true,
              indent: { left: 0, right: 0, firstLine: 0 },
              spacing: { before: ptToTwips(160), after: ptToTwips(24), line: 360 },
              children: [
                createTextRun(`• ${partLabel} •`, style, {
                  fontFamily: style.fonts.heading,
                  sizePt: Math.max(14, style.headings.h2.fontSizePt),
                  bold: true,
                  color: '475569',
                }),
                ...(cleanPartBody
                  ? [
                      new TextRun({ break: 1 }),
                      ...createBidiTextRuns(cleanPartBody, style, {
                        fontFamily: style.fonts.heading,
                        sizePt: style.headings.h1.fontSizePt + 4,
                        bold: true,
                        color: '000000',
                      }),
                    ]
                  : []),
              ],
            })
          );
          pushManualPageBreak();
        } else if (blk.kind === 'epigraph') {
          const lines = blk.body.split(/\r?\n/).filter((l) => l.trim().length > 0);
          const quoteBody = lines.length > 1 ? lines.slice(0, -1).join(' ') : blk.body;
          const attribution = lines.length > 1 ? lines[lines.length - 1] : blk.title;
          const epiIndent = mmToTwips(Math.max(14, style.blockquoteIndentMm + 4));

          currentChunk.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: AlignmentType.CENTER,
              keepNext: Boolean(attribution),
              keepLines: true,
              spacing: { before: ptToTwips(14), after: ptToTwips(4), line: 276 },
              indent: {
                left: epiIndent,
                right: epiIndent,
                firstLine: 0,
              },
              border: {
                top: { color: 'CBD5E1', space: 8, style: BorderStyle.SINGLE, size: 4 },
                bottom: !attribution
                  ? { color: 'CBD5E1', space: 8, style: BorderStyle.SINGLE, size: 4 }
                  : undefined,
              },
              children: createBidiTextRuns(quoteBody, style, {
                sizePt: Math.max(9.5, style.body.fontSizePt - 0.5),
                italics: true,
                color: '334155',
              }),
            })
          );
          if (attribution) {
            const cleanAttr = attribution.replace(/^[•\-–—]\s*/, '').trim();
            currentChunk.push(
              new Paragraph({
                bidirectional: isRtl,
                alignment: AlignmentType.END,
                keepLines: true,
                spacing: { after: ptToTwips(18) },
                indent: {
                  left: epiIndent,
                  right: epiIndent,
                  firstLine: 0,
                },
                border: {
                  bottom: { color: 'CBD5E1', space: 8, style: BorderStyle.SINGLE, size: 4 },
                },
                children: createBidiTextRuns(`— ${cleanAttr}`, style, {
                  sizePt: Math.max(9, style.body.fontSizePt - 1),
                  bold: true,
                  color: '0F4761',
                }),
              })
            );
          }
          lastWasManualPageBreak = false;
        } else if (blk.kind === 'summary') {
          currentChunk.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: mapAlignment(style.body.alignment, isRtl),
              keepNext: true,
              spacing: { before: ptToTwips(10), after: ptToTwips(4) },
              indent: { left: mmToTwips(4), right: mmToTwips(4), firstLine: 0 },
              shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
              border: {
                top: { color: '94A3B8', size: 6, style: BorderStyle.SINGLE },
                right: isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
                left: !isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
              },
              children: [
                createTextRun(
                  blk.title || (style.language === 'fa' ? 'نکته کلیدی' : 'Key Note'),
                  style,
                  {
                    fontFamily: style.fonts.heading,
                    sizePt: style.body.fontSizePt + 0.5,
                    bold: true,
                    color: '0F172A',
                  }
                ),
              ],
            }),
            new Paragraph({
              bidirectional: isRtl,
              alignment: mapAlignment(style.body.alignment, isRtl),
              spacing: {
                before: ptToTwips(2),
                after: ptToTwips(14),
                line: Math.round(style.body.lineSpacing * 230),
              },
              indent: { left: mmToTwips(4), right: mmToTwips(4), firstLine: 0 },
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' },
              border: {
                bottom: { color: '94A3B8', size: 6, style: BorderStyle.SINGLE },
                right: isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
                left: !isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
              },
              children: createBidiTextRuns(blk.body, style, {
                sizePt: Math.max(9.5, style.body.fontSizePt - 0.5),
                color: '1E293B',
              }),
            })
          );
          lastWasManualPageBreak = false;
        }
        justAfterHeading = true;
        i += 1;
        continue;
      }
    }

    if (token.type === 'hr') {
      currentChunk.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          indent: { left: 0, right: 0, firstLine: 0 },
          spacing: { before: ptToTwips(12), after: ptToTwips(12) },
          children: [
            createTextRun('*   *   *', style, {
              sizePt: style.body.fontSizePt,
              color: '64748B',
            }),
          ],
        })
      );
      lastWasManualPageBreak = false;
      justAfterHeading = true;
      i += 1;
      continue;
    }

    if (
      (token.type === 'html_block' && /<!--\s*pagebreak\s*-->/i.test(token.content)) ||
      (token.type === 'paragraph_open' &&
        tokens[i + 1]?.type === 'inline' &&
        /^(\\pagebreak|<!--\s*pagebreak\s*-->)$/i.test(tokens[i + 1].content.trim()))
    ) {
      pushManualPageBreak();
      i += token.type === 'paragraph_open' ? 3 : 1;
      continue;
    }

    if (token.type === 'heading_open') {
      const levelNum = Math.min(4, Math.max(1, Number(token.tag.replace('h', '')))) as 1 | 2 | 3 | 4;
      const inlineToken = tokens[i + 1];
      const hRaw = inlineToken?.content?.trim() ?? '';
      const isFirstChapter = levelNum === 1 && chapterCount === 0;
      let combinedSubtitle: string | undefined;
      let advance = 3;

      if (levelNum === 1) {
        popRedundantPageBreak();
        chapterCount += 1;
        chapterFigureCount = 0;
        chapterChartCount = 0;
        chapterTableCount = 0;
        if (splitOnOddChapter && !isFirstChapter && currentChunk.length > 0) {
          currentChunk = [];
          chapterChunks.push(currentChunk);
        }
      } else if (levelNum === 2 && BARE_CHAPTER_RE.test(hRaw)) {
        popRedundantPageBreak();
      }

      if (
        (levelNum === 1 || levelNum === 2) &&
        !hRaw.includes(':') &&
        !hRaw.includes('：') &&
        BARE_CHAPTER_RE.test(hRaw) &&
        tokens[i + 3]?.type === 'paragraph_open' &&
        tokens[i + 4]?.type === 'inline'
      ) {
        const nextText = tokens[i + 4].content.trim().replace(/^\*\*|\*\*$/g, '').trim();
        if (nextText.length > 0 && nextText.length <= 75 && !/[.؟!]$/.test(nextText)) {
          combinedSubtitle = nextText;
          advance = 6;
        }
      }

      const headingParas = buildHeadingParagraphs(
        levelNum,
        inlineToken,
        style,
        footnotesByLabel,
        mathMap,
        headingCounters,
        isFirstChapter,
        splitOnOddChapter && levelNum === 1,
        combinedSubtitle
      );
      currentChunk.push(...headingParas);
      lastWasManualPageBreak = Boolean(levelNum === 1 && style.editorial.chapterTitleOnSeparatePage);
      justAfterHeading = true;
      i += advance;
      continue;
    }

    if (token.type === 'paragraph_open') {
      const inlineToken = tokens[i + 1];
      const inlineText = inlineToken?.content?.trim() ?? '';
      const inlineChildren = inlineToken?.children ?? [];

      const mathEntry = mathMap.get(inlineText);
      if (mathEntry) {
        currentChunk.push(
          new Paragraph({
            bidirectional: false,
            alignment:
              style.editorial.mathAlignment === 'left'
                ? AlignmentType.LEFT
                : AlignmentType.CENTER,
            spacing: { before: ptToTwips(10), after: ptToTwips(10) },
            children: [latexToDocxMath(mathEntry.expr)],
          })
        );
        lastWasManualPageBreak = false;
        justAfterHeading = false;
        i += 3;
        continue;
      }

      if (inlineChildren.length === 1 && inlineChildren[0].type === 'image') {
        const imgTok = inlineChildren[0];
        const src = imgTok.attrGet('src') || '';
        const rawAlt = (imgTok.content || imgTok.attrGet('alt') || '').trim();
        const media = mediaMap.get(src);

        if (media) {
          const noCaption = !rawAlt || /\{nocaption\}/i.test(rawAlt);
          const aspect = media.height > 0 ? media.width / media.height : 1.5;
          const targetWidth = Math.min(media.width, maxImgWidthPx);
          const targetHeight = Math.round(targetWidth / aspect);

          if (noCaption) {
            currentChunk.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                indent: { left: 0, right: 0, firstLine: 0 },
                spacing: { before: ptToTwips(8), after: ptToTwips(8) },
                children: [
                  new ImageRun({
                    data: new Uint8Array(media.buffer),
                    transformation: { width: targetWidth, height: targetHeight },
                    type: detectImageType(media.mimeType),
                  }),
                ],
              })
            );
            lastWasManualPageBreak = false;
            justAfterHeading = false;
            i += 3;
            continue;
          }

          const chartPrefixMatch = rawAlt.match(/^(?:نمودار|Chart)\s*[:：]\s*(.*)$/i);
          const isChart = Boolean(chartPrefixMatch);
          const cleanAlt = chartPrefixMatch ? chartPrefixMatch[1].trim() : rawAlt;

          if (isChart) {
            chartCount += 1;
            chapterChartCount += 1;
          } else {
            figureCount += 1;
            chapterFigureCount += 1;
          }

          const captionPara = new Paragraph({
            style: 'Caption',
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            keepLines: true,
            indent: thesis.enabled
              ? { left: 0, right: 0, firstLine: 0 }
              : { left: mmToTwips(8), right: mmToTwips(8), firstLine: 0 },
            border: !thesis.enabled
              ? {
                  bottom: { color: 'E2E8F0', space: 5, style: BorderStyle.SINGLE, size: 4 },
                }
              : undefined,
            spacing: {
              before: ptToTwips(6),
              after: thesis.enabled ? mmToTwips(10) : ptToTwips(14),
              line: thesis.enabled ? undefined : 260,
            },
            children: buildSeqCaptionChildren(
              isChart ? 'chart' : 'figure',
              style,
              chapterCount,
              style.editorial.chapterPrefixedCaptions && chapterCount > 0
                ? isChart
                  ? chapterChartCount
                  : chapterFigureCount
                : isChart
                  ? chartCount
                  : figureCount,
              cleanAlt,
              thesis.enabled
            ),
          });

          const imgPara = new Paragraph({
            alignment: AlignmentType.CENTER,
            indent: { left: 0, right: 0, firstLine: 0 },
            keepNext: style.editorial.figureCaptionPosition === 'below',
            spacing: { before: thesis.enabled ? mmToTwips(10) : ptToTwips(12), after: ptToTwips(4) },
            children: [
              new ImageRun({
                data: new Uint8Array(media.buffer),
                transformation: { width: targetWidth, height: targetHeight },
                type: detectImageType(media.mimeType),
              }),
            ],
          });

          if (style.editorial.figureCaptionPosition === 'above') {
            currentChunk.push(captionPara, imgPara);
          } else {
            currentChunk.push(imgPara, captionPara);
          }
          lastWasManualPageBreak = false;
          justAfterHeading = false;
          i += 3;
          continue;
        }
      }

      const textWithoutMathTokens = inlineText
        .replace(/MDBOOKMATH(?:DISPLAY|INLINE)\d+END/g, '')
        .trim();
      const paraIsLatin = isRtl && isPredominantlyLatin(textWithoutMathTokens);
      const applyIndent =
        style.body.firstLineIndentMm > 0 && !(style.body.noIndentAfterHeading && justAfterHeading);

      currentChunk.push(
        new Paragraph({
          bidirectional: paraIsLatin ? false : isRtl,
          alignment: paraIsLatin
            ? style.body.alignment === 'both'
              ? AlignmentType.BOTH
              : AlignmentType.LEFT
            : mapAlignment(style.body.alignment, isRtl),
          widowControl: style.body.widowControl,
          spacing: {
            before: ptToTwips(style.body.spaceBeforePt),
            after: ptToTwips(style.body.spaceAfterPt),
            line: Math.round(style.body.lineSpacing * 240),
          },
          indent: applyIndent ? { firstLine: mmToTwips(style.body.firstLineIndentMm) } : undefined,
          children: parseInlineRuns(
            inlineChildren,
            style,
            footnotesByLabel,
            mathMap,
            paraIsLatin
              ? {
                  fontFamily: style.fonts.latinFallback || 'Times New Roman',
                  sizePt: Math.min(12, style.body.fontSizePt),
                  forceLtr: true,
                }
              : undefined
          ),
        })
      );
      lastWasManualPageBreak = false;
      justAfterHeading = false;
      i += 3;
      continue;
    }

    if (token.type === 'blockquote_open') {
      const bqTokens: MdToken[] = [];
      i += 1;
      while (i < tokens.length && tokens[i].type !== 'blockquote_close') {
        if (tokens[i].type === 'inline') bqTokens.push(tokens[i]);
        i += 1;
      }

      const bqAccentColor = thesis.enabled
        ? '64748B'
        : (style.headings.h4.colorHex || '0F4761').replace(/^#/, '');

      bqTokens.forEach((bqTok, bqIdx) => {
        const bqIsLatin = isRtl && isPredominantlyLatin(bqTok.content ?? '');
        const isFirst = bqIdx === 0;
        const isLast = bqIdx === bqTokens.length - 1;
        const accentSideBorder = {
          color: bqAccentColor,
          space: 10,
          style: BorderStyle.SINGLE,
          size: thesis.enabled ? 12 : 18,
        };

        currentChunk.push(
          new Paragraph({
            bidirectional: bqIsLatin ? false : isRtl,
            alignment: bqIsLatin ? AlignmentType.LEFT : mapAlignment(style.body.alignment, isRtl),
            keepLines: true,
            spacing: {
              before: ptToTwips(isFirst ? (thesis.enabled ? 6 : 10) : 4),
              after: ptToTwips(isLast ? (thesis.enabled ? 6 : 10) : 4),
              line: Math.round(style.body.lineSpacing * (thesis.enabled ? 240 : 225)),
            },
            indent: {
              left: mmToTwips(style.blockquoteIndentMm),
              right: mmToTwips(style.blockquoteIndentMm),
              firstLine: 0,
            },
            shading: !thesis.enabled
              ? { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' }
              : undefined,
            border: {
              ...(isRtl && !bqIsLatin ? { right: accentSideBorder } : { left: accentSideBorder }),
              ...(!thesis.enabled && isFirst
                ? { top: { color: 'E2E8F0', space: 6, style: BorderStyle.SINGLE, size: 4 } }
                : {}),
              ...(!thesis.enabled && isLast
                ? { bottom: { color: 'E2E8F0', space: 6, style: BorderStyle.SINGLE, size: 4 } }
                : {}),
            },
            children: parseInlineRuns(bqTok.children ?? [], style, footnotesByLabel, mathMap, {
              fontFamily: bqIsLatin ? style.fonts.latinFallback || 'Times New Roman' : undefined,
              sizePt: Math.max(9.5, style.body.fontSizePt - 0.5),
              color: thesis.enabled ? '334155' : '1E293B',
              forceLtr: bqIsLatin,
            }),
          })
        );
      });

      lastWasManualPageBreak = false;
      justAfterHeading = false;
      i += 1;
      continue;
    }

    if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
      const isOrdered = token.type === 'ordered_list_open';
      const closeType = isOrdered ? 'ordered_list_close' : 'bullet_list_close';
      let itemIndex = 1;
      i += 1;
      while (i < tokens.length && tokens[i].type !== closeType) {
        if (tokens[i].type === 'inline') {
          const itemIsLatin = isRtl && isPredominantlyLatin(tokens[i].content ?? '');
          const bulletPrefix = isOrdered
            ? `${formatNumber(itemIndex++, itemIsLatin ? 'latin' : style.numerals)}. `
            : '• ';
          currentChunk.push(
            new Paragraph({
              bidirectional: itemIsLatin ? false : isRtl,
              alignment: itemIsLatin
                ? AlignmentType.LEFT
                : mapAlignment(style.body.alignment, isRtl),
              spacing: {
                before: ptToTwips(2),
                after: ptToTwips(4),
                line: Math.round(style.body.lineSpacing * 240),
              },
              indent: itemIsLatin
                ? { left: mmToTwips(8), hanging: mmToTwips(4) }
                : { start: mmToTwips(8), hanging: mmToTwips(4) },
              children: [
                createTextRun(bulletPrefix, style, {
                  fontFamily: itemIsLatin ? style.fonts.latinFallback || 'Times New Roman' : undefined,
                  sizePt: itemIsLatin ? Math.min(12, style.body.fontSizePt) : undefined,
                  bold: isOrdered,
                  forceLtr: itemIsLatin,
                }),
                ...parseInlineRuns(
                  tokens[i].children ?? [],
                  style,
                  footnotesByLabel,
                  mathMap,
                  itemIsLatin
                    ? {
                        fontFamily: style.fonts.latinFallback || 'Times New Roman',
                        sizePt: Math.min(12, style.body.fontSizePt),
                        forceLtr: true,
                      }
                    : undefined
                ),
              ],
            })
          );
        }
        i += 1;
      }
      lastWasManualPageBreak = false;
      justAfterHeading = false;
      i += 1;
      continue;
    }

    if (token.type === 'fence' || token.type === 'code_block') {
      const lines = token.content.replace(/\n$/, '').split('\n');
      const codeRuns: TextRun[] = [];
      lines.forEach((line, idx) => {
        if (idx > 0) codeRuns.push(new TextRun({ break: 1 }));
        codeRuns.push(...createCodeLineRuns(line, style));
      });

      currentChunk.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.LEFT,
          keepLines: true,
          spacing: { before: ptToTwips(8), after: ptToTwips(8), line: 276 },
          indent: { left: mmToTwips(4), right: mmToTwips(4), firstLine: 0 },
          shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
          border: {
            top: { color: 'CBD5E1', size: 4, style: BorderStyle.SINGLE },
            bottom: { color: 'CBD5E1', size: 4, style: BorderStyle.SINGLE },
            left: { color: '64748B', size: 12, style: BorderStyle.SINGLE },
            right: { color: 'CBD5E1', size: 4, style: BorderStyle.SINGLE },
          },
          children: codeRuns,
        })
      );
      lastWasManualPageBreak = false;
      justAfterHeading = false;
      i += 1;
      continue;
    }

    if (token.type === 'table_open') {
      const captionMeta = pendingTableCaptionMeta;
      pendingTableCaptionMeta = undefined;
      const shouldEmitTableCaption = Boolean(thesis.enabled || captionMeta?.title?.trim());
      if (shouldEmitTableCaption) {
        tableCount += 1;
        chapterTableCount += 1;
      }

      const rawRows: Array<{ isHeader: boolean; cells: MdToken[] }> = [];
      let scanInHeader = false;
      i += 1;
      while (i < tokens.length && tokens[i].type !== 'table_close') {
        if (tokens[i].type === 'thead_open') scanInHeader = true;
        if (tokens[i].type === 'thead_close') scanInHeader = false;
        if (tokens[i].type === 'tr_open') {
          const rowCells: MdToken[] = [];
          i += 1;
          while (i < tokens.length && tokens[i].type !== 'tr_close') {
            if (tokens[i].type === 'th_open' || tokens[i].type === 'td_open') {
              rowCells.push(tokens[i + 1]);
              i += 3;
              continue;
            }
            i += 1;
          }
          rawRows.push({ isHeader: scanInHeader, cells: rowCells });
        }
        i += 1;
      }

      const maxCols = rawRows.reduce((m, r) => Math.max(m, r.cells.length), 0);
      const allCellText = rawRows
        .flatMap((r) => r.cells.map((c) => c?.content ?? ''))
        .join(' ');
      const persianChars = (allCellText.match(/[\u0600-\u06FF]/g) ?? []).length;
      const latinChars = (allCellText.match(/[A-Za-z]/g) ?? []).length;

      const isCompactTable = Boolean(captionMeta?.compact) || maxCols >= 7;
      const tableIsLtr =
        Boolean(captionMeta?.ltr) ||
        (latinChars >= 10 && persianChars === 0) ||
        (maxCols >= 7 && latinChars > persianChars * 2);

      const effectiveTableFontSize = isCompactTable
        ? Math.min(style.tableFontSizePt, 8.5)
        : style.tableFontSizePt;
      const cellPadV = isCompactTable ? ptToTwips(2.5) : ptToTwips(5);
      const cellPadH = isCompactTable ? ptToTwips(3) : ptToTwips(6);

      let bodyRowIdx = 0;
      const rows: TableRow[] = rawRows.map((rawRow) => {
        const inHeader = rawRow.isHeader;
        const isZebraRow = !inHeader && tableStyleVariant === 'darkHeader' && bodyRowIdx % 2 === 1;
        if (!inHeader) bodyRowIdx += 1;

        const cells = rawRow.cells.map((inlineTok) => {
          const cellText = inlineTok?.content ?? '';
          const cellIsLatin = tableIsLtr || (isRtl && isPredominantlyLatin(cellText));

          const cellShading =
            inHeader && tableStyleVariant === 'darkHeader'
              ? { type: ShadingType.CLEAR, fill: '1E293B', color: 'auto' }
              : inHeader && tableStyleVariant === 'grid'
                ? { type: ShadingType.CLEAR, fill: 'E2E8F0', color: 'auto' }
                : isZebraRow
                  ? { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' }
                  : undefined;

          const cellBorders =
            tableStyleVariant === 'academic'
              ? {
                  top: inHeader
                    ? { style: BorderStyle.SINGLE, size: 12, color: '0F172A' }
                    : { style: BorderStyle.NONE, size: 0, color: 'auto' },
                  bottom: inHeader
                    ? { style: BorderStyle.SINGLE, size: 8, color: '0F172A' }
                    : { style: BorderStyle.NONE, size: 0, color: 'auto' },
                  left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                  right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                }
              : tableStyleVariant === 'darkHeader'
                ? {
                    top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                    right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                  }
                : undefined;

          return new TableCell({
            shading: cellShading,
            borders: cellBorders,
            margins: {
              top: cellPadV,
              bottom: cellPadV,
              left: cellPadH,
              right: cellPadH,
            },
            children: [
              new Paragraph({
                bidirectional: cellIsLatin ? false : isRtl,
                alignment: AlignmentType.CENTER,
                indent: { left: 0, right: 0, firstLine: 0 },
                spacing: { line: 240 },
                children: parseInlineRuns(
                  inlineTok?.children ?? [],
                  style,
                  footnotesByLabel,
                  mathMap,
                  {
                    fontFamily: cellIsLatin
                      ? style.fonts.latinFallback || 'Times New Roman'
                      : undefined,
                    sizePt: effectiveTableFontSize,
                    bold: inHeader,
                    color: inHeader && tableStyleVariant === 'darkHeader' ? 'FFFFFF' : undefined,
                    forceLtr: cellIsLatin,
                  }
                ),
              }),
            ],
          });
        });

        return new TableRow({
          tableHeader: inHeader && style.editorial.repeatTableHeaderRow,
          cantSplit: true,
          children: cells,
        });
      });

      const tableBorders =
        tableStyleVariant === 'academic'
          ? {
              top: { style: BorderStyle.SINGLE, size: 12, color: '0F172A' },
              bottom: { style: BorderStyle.SINGLE, size: 12, color: '0F172A' },
              left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            }
          : tableStyleVariant === 'darkHeader'
            ? {
                top: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
                bottom: { style: BorderStyle.SINGLE, size: 8, color: '1E293B' },
                left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              }
            : undefined;

      const docxTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: tableIsLtr ? false : isRtl,
        borders: tableBorders,
        rows,
      });

      if (shouldEmitTableCaption) {
        const tableCaption = new Paragraph({
          style: 'Caption',
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          keepNext: style.editorial.tableCaptionPosition === 'above',
          keepLines: true,
          indent: thesis.enabled
            ? { left: 0, right: 0, firstLine: 0 }
            : { left: mmToTwips(8), right: mmToTwips(8), firstLine: 0 },
          spacing: {
            before: thesis.enabled ? ptToTwips(24) : ptToTwips(8),
            after: thesis.enabled ? ptToTwips(6) : ptToTwips(12),
            line: thesis.enabled ? undefined : 260,
          },
          children: buildSeqCaptionChildren(
            'table',
            style,
            chapterCount,
            style.editorial.chapterPrefixedCaptions && chapterCount > 0
              ? chapterTableCount
              : tableCount,
            captionMeta?.title,
            thesis.enabled
          ),
        });
        if (style.editorial.tableCaptionPosition === 'above') {
          currentChunk.push(tableCaption, docxTable);
        } else {
          currentChunk.push(docxTable, tableCaption);
        }
      } else {
        currentChunk.push(docxTable);
      }

      const nextIsTableNote =
        tokens[i + 1]?.type === 'html_block' &&
        /MDBOOK_TNOTE_\d+/.test(tokens[i + 1].content);
      if (!nextIsTableNote) {
        currentChunk.push(
          new Paragraph({
            spacing: { after: thesis.enabled ? ptToTwips(16) : ptToTwips(8) },
            children: [],
          })
        );
      }
      lastWasManualPageBreak = false;
      justAfterHeading = false;
      i += 1;
      continue;
    }

    i += 1;
  }

  if (citedEntries.length > 0) {
    popRedundantPageBreak();
    currentChunk.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        bidirectional: isRtl,
        alignment: mapAlignment(style.headings.h1.alignment, isRtl),
        pageBreakBefore: true,
        keepNext: true,
        indent: { left: 0, right: 0, firstLine: 0 },
        spacing: { before: ptToTwips(24), after: ptToTwips(14) },
        children: [
          createTextRun(style.citations.bibliographyHeading, style, {
            fontFamily: style.fonts.heading,
            sizePt: Math.min(18, style.headings.h1.fontSizePt),
            bold: true,
            color: '000000',
          }),
        ],
      })
    );

    citedEntries.forEach((entry, idx) => {
      const latinEntry = isLatinBibEntry(entry);
      const formatted = formatBibliographyEntry(entry, style.citations.style, idx, style.numerals);

      if (latinEntry) {
        currentChunk.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.LEFT,
            spacing: { after: ptToTwips(6), line: 240 },
            indent: {
              left: mmToTwips(style.citations.hangingIndentMm),
              hanging: mmToTwips(style.citations.hangingIndentMm),
            },
            children: [
              createTextRun(formatted, style, {
                fontFamily: style.fonts.latinFallback || 'Times New Roman',
                sizePt: Math.min(12, style.body.fontSizePt),
                forceLtr: true,
              }),
            ],
          })
        );
      } else {
        currentChunk.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: mapAlignment(style.body.alignment, isRtl),
            spacing: { after: ptToTwips(6), line: 240 },
            indent: {
              start: mmToTwips(style.citations.hangingIndentMm),
              hanging: mmToTwips(style.citations.hangingIndentMm),
            },
            children: createBidiTextRuns(formatted, style),
          })
        );
      }
    });
  }

  const appendSimpleThesisSection = (headingTitle: string, rawText: string | undefined) => {
    if (!rawText?.trim()) return;
    popRedundantPageBreak();
    currentChunk.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        pageBreakBefore: true,
        keepNext: true,
        indent: { left: 0, right: 0, firstLine: 0 },
        spacing: { before: ptToTwips(24), after: ptToTwips(16) },
        children: [
          createTextRun(headingTitle, style, {
            fontFamily: style.fonts.heading,
            sizePt: 16,
            bold: true,
            color: '000000',
          }),
        ],
      }),
      ...rawText
        .trim()
        .split(/\r?\n\r?\n/)
        .filter(Boolean)
        .map(
          (para) =>
            new Paragraph({
              bidirectional: isRtl,
              alignment: AlignmentType.BOTH,
              spacing: { after: ptToTwips(8), line: Math.round(style.body.lineSpacing * 240) },
              children: createBidiTextRuns(para.replace(/\r?\n/g, ' ').trim(), style),
            })
        )
    );
  };

  if (thesis.enabled) {
    appendSimpleThesisSection('پیوست‌ها', thesis.appendixMarkdown);
    appendSimpleThesisSection('ترجمان دانش', thesis.knowledgeTranslationMarkdown);
    appendSimpleThesisSection('صورت‌جلسه دفاع از پایان‌نامه', thesis.defenseMinutesText);
  }

  const footnotes: Record<number, { children: Paragraph[] }> = {};
  footnotesByLabel.forEach((fn) => {
    footnotes[fn.id] = {
      children: fn.paragraphs.map(
        (paraText, pIdx) =>
          new Paragraph({
            bidirectional: isRtl,
            alignment: mapAlignment(style.body.alignment, isRtl),
            spacing: {
              before: pIdx > 0 ? ptToTwips(3) : 0,
              after: ptToTwips(2),
              line: Math.round(style.citations.footnoteLineSpacing * 240),
            },
            children: createBidiTextRuns(paraText, style, {
              fontFamily: style.fonts.footnote,
              sizePt: style.citations.footnoteFontSizePt,
            }),
          })
      ),
    };
  });

  const sections: ISectionOptions[] = [];
  const pageSize = {
    width: mmToTwips(style.page.widthMm),
    height: mmToTwips(style.page.heightMm),
  };
  const pageMargins = {
    top: mmToTwips(style.page.marginsMm.top),
    bottom: mmToTwips(style.page.marginsMm.bottom),
    left: mmToTwips(isRtl ? style.page.marginsMm.outer : style.page.marginsMm.inner),
    right: mmToTwips(isRtl ? style.page.marginsMm.inner : style.page.marginsMm.outer),
    header: mmToTwips(style.page.marginsMm.headerDistance),
    footer: mmToTwips(style.page.marginsMm.footerDistance),
  };

  const bismillahMedia = thesis.bismillahImagePath
    ? mediaMap.get(thesis.bismillahImagePath)
    : undefined;
  const signatureMedia = thesis.signatureImagePath
    ? mediaMap.get(thesis.signatureImagePath)
    : undefined;
  const coverMedia = cover.coverImagePath ? mediaMap.get(cover.coverImagePath) : undefined;

  if (thesis.enabled && thesis.includeBlankPages) {
    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSize, margin: pageMargins },
      },
      children: [new Paragraph({ children: [] })],
    });
  }

  if (thesis.enabled && thesis.includeBismillah) {
    const bismillahChildren: Paragraph[] = [];
    if (bismillahMedia) {
      const aspect =
        bismillahMedia.height > 0 ? bismillahMedia.width / bismillahMedia.height : 2.0;
      const w = mmToPixels96Dpi(110);
      bismillahChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(180) },
          children: [
            new ImageRun({
              data: new Uint8Array(bismillahMedia.buffer),
              transformation: { width: w, height: Math.round(w / aspect) },
              type: detectImageType(bismillahMedia.mimeType),
            }),
          ],
        })
      );
    } else {
      bismillahChildren.push(
        new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(210) },
          children: [
            createTextRun('بسم الله الرحمن الرحیم', style, {
              fontFamily: style.fonts.heading,
              sizePt: 22,
              bold: true,
              color: '000000',
            }),
          ],
        })
      );
    }

    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSize, margin: pageMargins },
      },
      children: bismillahChildren,
    });
  }

  if (cover.enabled) {
    const coverChildren: Paragraph[] = [];

    if (cover.fullImageOnly && coverMedia) {
      const fullWidthPx = mmToPixels96Dpi(style.page.widthMm);
      const fullHeightPx = mmToPixels96Dpi(style.page.heightMm);
      coverChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new ImageRun({
              data: new Uint8Array(coverMedia.buffer),
              transformation: { width: fullWidthPx, height: fullHeightPx },
              type: detectImageType(coverMedia.mimeType),
            }),
          ],
        })
      );
      sections.push({
        properties: {
          type: SectionType.NEXT_PAGE,
          page: {
            size: pageSize,
            margin: { top: 0, bottom: 0, left: 0, right: 0 },
          },
        },
        children: coverChildren,
      });
    } else if (thesis.enabled) {
      const extraTopTwips = mmToTwips(Math.max(0, 30 - style.page.marginsMm.top));
      if (coverMedia) {
        const logoPx = mmToPixels96Dpi(20);
        coverChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: extraTopTwips, after: ptToTwips(10), line: 240 },
            children: [
              new ImageRun({
                data: new Uint8Array(coverMedia.buffer),
                transformation: { width: logoPx, height: logoPx },
                type: detectImageType(coverMedia.mimeType),
              }),
            ],
          })
        );
      }

      if (thesis.university) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { before: coverMedia ? 0 : extraTopTwips, after: ptToTwips(6), line: 240 },
            children: [
              createTextRun(thesis.university, style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
                color: '000000',
              }),
            ],
          })
        );
      }
      if (thesis.faculty) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(6), line: 240 },
            children: [
              createTextRun(thesis.faculty, style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
                color: '000000',
              }),
            ],
          })
        );
      }
      if (thesis.degree) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(28), line: 240 },
            children: [
              createTextRun(thesis.degree, style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
                color: '000000',
              }),
            ],
          })
        );
      }

      coverChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { after: ptToTwips(8), line: 240 },
          children: [
            createTextRun('عنوان:', style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
              color: '000000',
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { after: ptToTwips(36), line: 240 },
          children: createBidiTextRuns(cover.title || project.name, style, {
            fontFamily: style.fonts.heading,
            sizePt: 16,
            bold: true,
            color: '000000',
          }),
        })
      );

      if (thesis.supervisor) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(4), line: 240 },
            children: [
              createTextRun('استاد راهنما:', style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
                color: '000000',
              }),
            ],
          }),
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(16), line: 240 },
            children: createBidiTextRuns(thesis.supervisor, style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
              color: '000000',
            }),
          })
        );
      }

      if (thesis.advisor) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(4), line: 240 },
            children: [
              createTextRun('استاد مشاور:', style, {
                fontFamily: style.fonts.heading,
                sizePt: 12,
                bold: true,
                color: '000000',
              }),
            ],
          }),
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(28), line: 240 },
            children: createBidiTextRuns(thesis.advisor, style, {
              fontFamily: style.fonts.heading,
              sizePt: 12,
              bold: true,
              color: '000000',
            }),
          })
        );
      }

      if (cover.author) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(4), line: 240 },
            children: [
              createTextRun('نگارنده:', style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
                color: '000000',
              }),
            ],
          }),
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(28), line: 240 },
            children: createBidiTextRuns(cover.author, style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
              color: '000000',
            }),
          })
        );
      }

      if (cover.year) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(6), line: 240 },
            children: [
              createTextRun(cover.year, style, {
                fontFamily: style.fonts.heading,
                sizePt: 12,
                bold: true,
                color: '000000',
              }),
            ],
          })
        );
      }
      if (thesis.registerNumber) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { line: 240 },
            children: [
              createTextRun(`شماره پایان‌نامه: ${thesis.registerNumber}`, style, {
                fontFamily: style.fonts.heading,
                sizePt: 12,
                bold: true,
                color: '000000',
              }),
            ],
          })
        );
      }

      sections.push({
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pageSize, margin: pageMargins },
        },
        children: coverChildren,
      });
    } else {
      if (coverMedia) {
        const aspect = coverMedia.height > 0 ? coverMedia.width / coverMedia.height : 0.7;
        const w = Math.min(coverMedia.width, maxImgWidthPx * 0.75);
        coverChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(20), after: ptToTwips(24) },
            children: [
              new ImageRun({
                data: new Uint8Array(coverMedia.buffer),
                transformation: { width: w, height: Math.round(w / aspect) },
                type: detectImageType(coverMedia.mimeType),
              }),
            ],
          })
        );
      }

      coverChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(coverMedia ? 16 : 120), after: ptToTwips(16) },
          children: createBidiTextRuns(cover.title || project.name, style, {
            fontFamily: style.fonts.heading,
            sizePt: 26,
            bold: true,
            color: '000000',
          }),
        })
      );

      if (cover.subtitle) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(32) },
            children: createBidiTextRuns(cover.subtitle, style, {
              fontFamily: style.fonts.heading,
              sizePt: 15,
              color: '475569',
            }),
          })
        );
      }

      if (cover.author) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(48), after: ptToTwips(12) },
            children: createBidiTextRuns(cover.author, style, {
              fontFamily: style.fonts.body,
              sizePt: 14,
              bold: true,
            }),
          })
        );
      }

      if (cover.publisher || cover.year) {
        const imprint = [cover.publisher, cover.year].filter(Boolean).join(' — ');
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(64) },
            children: createBidiTextRuns(imprint, style, {
              fontFamily: style.fonts.body,
              sizePt: 11,
              color: '64748B',
            }),
          })
        );
      }

      sections.push({
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pageSize, margin: pageMargins },
        },
        children: coverChildren,
      });
    }
  }

  const frontMatterPages: Array<Array<Paragraph | Table | TableOfContents>> = [];

  if (thesis.enabled && thesis.declarationText?.trim()) {
    const page: Array<Paragraph | Table | TableOfContents> = [
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(16) },
        children: [
          createTextRun('اظهارنامه دانشجو', style, {
            fontFamily: style.fonts.heading,
            sizePt: 16,
            bold: true,
            color: '000000',
          }),
        ],
      }),
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.BOTH,
        spacing: { after: ptToTwips(24), line: Math.round(style.body.lineSpacing * 240) },
        children: createBidiTextRuns(thesis.declarationText.trim(), style),
      }),
    ];
    const sigPara = buildSignatureParagraph(signatureMedia, AlignmentType.END);
    if (sigPara) page.push(sigPara);
    page.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.END,
        spacing: { before: sigPara ? ptToTwips(4) : ptToTwips(28) },
        children: [
          createTextRun(
            `امضای دانشجو: ${cover.author || '.................'}    تاریخ: ${cover.year || '..........'}`,
            style
          ),
        ],
      })
    );
    frontMatterPages.push(page);
  }

  if (thesis.enabled && thesis.copyrightRulesText?.trim()) {
    const page: Array<Paragraph | Table | TableOfContents> = [
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(16) },
        children: [
          createTextRun('حق چاپ، نشر و مالکیت معنوی پایان‌نامه', style, {
            fontFamily: style.fonts.heading,
            sizePt: 16,
            bold: true,
            color: '000000',
          }),
        ],
      }),
      ...thesis.copyrightRulesText
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map(
          (line) =>
            new Paragraph({
              bidirectional: isRtl,
              alignment: AlignmentType.BOTH,
              spacing: { after: ptToTwips(8), line: Math.round(style.body.lineSpacing * 240) },
              children: createBidiTextRuns(line.trim(), style),
            })
        ),
    ];
    const sigPara = buildSignatureParagraph(signatureMedia, AlignmentType.END);
    if (sigPara) page.push(sigPara);
    page.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.END,
        spacing: { before: sigPara ? ptToTwips(4) : ptToTwips(24) },
        children: [
          createTextRun(
            `نام و نام خانوادگی دانشجو: ${cover.author || '.................'}    امضاء و تاریخ: ${cover.year || '..........'}`,
            style
          ),
        ],
      })
    );
    frontMatterPages.push(page);
  }

  if (frontMatter.copyrightText?.trim()) {
    frontMatterPages.push([
      new Paragraph({
        bidirectional: isRtl,
        alignment: mapAlignment(style.body.alignment, isRtl),
        spacing: { before: ptToTwips(24), after: ptToTwips(12), line: 280 },
        children: createBidiTextRuns(frontMatter.copyrightText.trim(), style, {
          sizePt: Math.max(9.5, style.body.fontSizePt - 1.5),
          color: '475569',
        }),
      }),
    ]);
  }

  if (frontMatter.dedication?.trim() || (thesis.enabled && thesis.acknowledgements?.trim())) {
    const page: Array<Paragraph | Table | TableOfContents> = [];
    if (frontMatter.dedication?.trim()) {
      page.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(48), after: ptToTwips(12) },
          children: [
            createTextRun(style.language === 'fa' ? 'تقدیم به' : 'Dedication', style, {
              fontFamily: style.fonts.heading,
              sizePt: 15,
              bold: true,
              color: '000000',
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { after: ptToTwips(28), line: 340 },
          children: createBidiTextRuns(frontMatter.dedication.trim(), style, {
            sizePt: style.body.fontSizePt,
            italics: true,
          }),
        })
      );
    }

    if (thesis.enabled && thesis.acknowledgements?.trim()) {
      page.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(24), after: ptToTwips(12) },
          children: [
            createTextRun('سپاسگزاری', style, {
              fontFamily: style.fonts.heading,
              sizePt: 15,
              bold: true,
              color: '000000',
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.BOTH,
          spacing: { after: ptToTwips(16), line: Math.round(style.body.lineSpacing * 240) },
          children: createBidiTextRuns(thesis.acknowledgements.trim(), style),
        })
      );
    }
    frontMatterPages.push(page);
  }

  if (frontMatter.abstract?.trim()) {
    const page: Array<Paragraph | Table | TableOfContents> = [
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(12) },
        children: [
          createTextRun(style.language === 'fa' ? 'چکیده' : 'Abstract', style, {
            fontFamily: style.fonts.heading,
            sizePt: style.headings.h2.fontSizePt,
            bold: true,
            color: '000000',
          }),
        ],
      }),
      ...frontMatter.abstract
        .trim()
        .split(/\r?\n\r?\n/)
        .filter(Boolean)
        .map(
          (para) =>
            new Paragraph({
              bidirectional: isRtl,
              alignment: mapAlignment(style.body.alignment, isRtl),
              spacing: { after: ptToTwips(10), line: Math.round(style.body.lineSpacing * 240) },
              children: createBidiTextRuns(para.replace(/\r?\n/g, ' ').trim(), style),
            })
        ),
    ];

    if (frontMatter.keywords?.trim()) {
      page.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: mapAlignment(style.body.alignment, isRtl),
          spacing: { before: ptToTwips(12), after: ptToTwips(16) },
          children: [
            createTextRun(style.language === 'fa' ? 'کلمات کلیدی: ' : 'Keywords: ', style, {
              bold: true,
            }),
            ...createBidiTextRuns(frontMatter.keywords.trim(), style),
          ],
        })
      );
    }
    frontMatterPages.push(page);
  }

  const abbrRows = thesis.enabled
    ? [...parseAbbreviations(thesis.abbreviations)].sort((a, b) =>
        a.symbol.localeCompare(b.symbol, 'en', { sensitivity: 'base' })
      )
    : [];
  if (abbrRows.length > 0) {
    frontMatterPages.push([
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(18) },
        children: [
          createTextRun('فهرست علائم و اختصارات', style, {
            fontFamily: style.fonts.heading,
            sizePt: 14,
            bold: true,
            color: '000000',
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: abbrRows.map(
          (row) =>
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 25, type: WidthType.PERCENTAGE },
                  borders: NO_CELL_BORDERS,
                  margins: { top: 40, bottom: 40, left: 60, right: 60 },
                  children: [
                    new Paragraph({
                      bidirectional: false,
                      alignment: AlignmentType.LEFT,
                      children: [
                        createTextRun(row.symbol, style, {
                          fontFamily: style.fonts.latinFallback || 'Times New Roman',
                          sizePt: 14,
                          forceLtr: true,
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 75, type: WidthType.PERCENTAGE },
                  borders: NO_CELL_BORDERS,
                  margins: { top: 40, bottom: 40, left: 60, right: 60 },
                  children: [
                    new Paragraph({
                      bidirectional: false,
                      alignment: AlignmentType.LEFT,
                      children: [
                        createTextRun(row.meaning, style, {
                          fontFamily: style.fonts.latinFallback || 'Times New Roman',
                          sizePt: 14,
                          forceLtr: true,
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            })
        ),
      }),
    ]);
  }

  if (includeToc) {
    const seqTableId = style.language === 'fa' ? 'جدول' : 'Table';
    const seqFigureId = style.language === 'fa' ? 'شکل' : 'Figure';
    const seqChartId = style.language === 'fa' ? 'نمودار' : 'Chart';

    const shouldEmitLot = lotMode === 'always' || (lotMode === 'auto' && tableCount > 0);
    const shouldEmitLof = lofMode === 'always' || (lofMode === 'auto' && figureCount > 0);
    const shouldEmitLoc = locMode === 'always' || (locMode === 'auto' && chartCount > 0);

    const tocPage: Array<Paragraph | Table | TableOfContents> = [
      ...buildListTitleAndColumnHeader(
        style.language === 'fa' ? 'فهرست مطالب' : 'Table of Contents',
        style,
        thesis.enabled,
        contentWidthTwips
      ),
      new TableOfContents('', {
        hyperlink: true,
        // Books include H1 (Parts/Preface) + H2 (Chapters) only; H3 subheadings stay out of TOC.
        // Theses include H1–H3 per university guidelines.
        headingStyleRange: thesis.enabled ? '1-3' : '1-2',
      }),
    ];

    if (frontMatter.tocColophon?.trim()) {
      tocPage.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          indent: { left: 0, right: 0, firstLine: 0 },
          spacing: { before: ptToTwips(32), after: ptToTwips(8), line: 260 },
          border: {
            top: { color: 'CBD5E1', space: 8, style: BorderStyle.SINGLE, size: 6 },
          },
          children: frontMatter.tocColophon
            .trim()
            .split(/\r?\n/)
            .flatMap((line, idx) => [
              ...(idx > 0 ? [new TextRun({ break: 1 })] : []),
              ...createBidiTextRuns(line.trim(), style, {
                sizePt: Math.max(8.5, style.body.fontSizePt - 1.5),
                color: '475569',
              }),
            ]),
        })
      );
    }
    frontMatterPages.push(tocPage);

    if (shouldEmitLot) {
      frontMatterPages.push([
        ...buildListTitleAndColumnHeader(
          style.language === 'fa' ? 'فهرست جداول' : 'List of Tables',
          style,
          thesis.enabled,
          contentWidthTwips
        ),
        new Paragraph({
          style: 'TableofFigures',
          bidirectional: isRtl,
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          children: [new SimpleField(`TOC \\h \\z \\c "${seqTableId}"`)],
        }),
      ]);
    }

    if (shouldEmitLof) {
      frontMatterPages.push([
        ...buildListTitleAndColumnHeader(
          style.language === 'fa' ? 'فهرست شکل‌ها' : 'List of Figures',
          style,
          thesis.enabled,
          contentWidthTwips
        ),
        new Paragraph({
          style: 'TableofFigures',
          bidirectional: isRtl,
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          children: [new SimpleField(`TOC \\h \\z \\c "${seqFigureId}"`)],
        }),
      ]);
    }

    if (shouldEmitLoc) {
      frontMatterPages.push([
        ...buildListTitleAndColumnHeader(
          style.language === 'fa' ? 'فهرست نمودارها' : 'List of Charts',
          style,
          thesis.enabled,
          contentWidthTwips
        ),
        new Paragraph({
          style: 'TableofFigures',
          bidirectional: isRtl,
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          children: [new SimpleField(`TOC \\h \\z \\c "${seqChartId}"`)],
        }),
      ]);
    }
  }

  if (frontMatterPages.length > 0) {
    const frontMatterChildren: Array<Paragraph | Table | TableOfContents> = [];
    frontMatterPages.forEach((pg, idx) => {
      if (idx > 0) frontMatterChildren.push(new Paragraph({ children: [new PageBreak()] }));
      frontMatterChildren.push(...pg);
    });

    const showFrontNum = style.headerFooter.frontMatterNumberFormat !== 'none';
    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: pageSize,
          margin: pageMargins,
          pageNumbers: showFrontNum
            ? {
                start: 1,
                formatType: mapPageNumberFormat(style.headerFooter.frontMatterNumberFormat),
              }
            : undefined,
        },
      },
      footers: showFrontNum
        ? {
            default: new Footer({
              children: [
                new Paragraph({
                  bidirectional: isRtl,
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      children: [PageNumber.CURRENT],
                      font: makeFontSpec(style.fonts.body),
                      size: ptToHalfPoints(Math.max(9.5, style.body.fontSizePt - 1.5)),
                      color: '64748B',
                    }),
                  ],
                }),
              ],
            }),
          }
        : undefined,
      children: frontMatterChildren,
    });
  }

  const oddHF = buildHeaderFooter(style, cover.title || project.name, cover.author || '', 'odd');
  const evenHF = buildHeaderFooter(style, cover.title || project.name, cover.author || '', 'even');

  chapterChunks.forEach((chunk, chunkIdx) => {
    const isFirstMainSection = chunkIdx === 0;
    sections.push({
      properties: {
        type: splitOnOddChapter ? SectionType.ODD_PAGE : SectionType.NEXT_PAGE,
        titlePage: style.editorial.differentFirstPage,
        page: {
          size: pageSize,
          margin: pageMargins,
          pageNumbers: isFirstMainSection
            ? {
                start: 1,
                formatType: mapPageNumberFormat(style.headerFooter.mainBodyNumberFormat),
              }
            : {
                formatType: mapPageNumberFormat(style.headerFooter.mainBodyNumberFormat),
              },
        },
      },
      headers: {
        default: oddHF.header,
        even: style.editorial.evenAndOddHeaders ? evenHF.header : oddHF.header,
      },
      footers: {
        default: oddHF.footer,
        even: style.editorial.evenAndOddHeaders ? evenHF.footer : oddHF.footer,
      },
      children: chunk,
    });
  });

  const hasEnglishBackMatter = Boolean(
    thesis.enabled &&
      (thesis.englishDeclaration?.trim() ||
        thesis.englishAbstract?.trim() ||
        thesis.englishTitle?.trim())
  );

  if (hasEnglishBackMatter) {
    const enChildren: Paragraph[] = [];
    const enFont = style.fonts.latinFallback || 'Times New Roman';

    if (thesis.englishDeclaration?.trim()) {
      enChildren.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(16), after: ptToTwips(18) },
          children: [
            createTextRun('Declaration', style, {
              fontFamily: enFont,
              sizePt: 14,
              bold: true,
              color: '000000',
              forceLtr: true,
            }),
          ],
        }),
        ...thesis.englishDeclaration
          .trim()
          .split(/\r?\n\r?\n/)
          .filter(Boolean)
          .map(
            (para) =>
              new Paragraph({
                bidirectional: false,
                alignment: AlignmentType.BOTH,
                spacing: { after: ptToTwips(12), line: 340 },
                children: [
                  createTextRun(para.replace(/\r?\n/g, ' ').trim(), style, {
                    fontFamily: enFont,
                    sizePt: 12,
                    forceLtr: true,
                  }),
                ],
              })
          )
      );
      const enSigPara = buildSignatureParagraph(signatureMedia, AlignmentType.RIGHT);
      if (enSigPara) enChildren.push(enSigPara);
      enChildren.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.RIGHT,
          spacing: { before: enSigPara ? ptToTwips(4) : ptToTwips(24), after: ptToTwips(6) },
          children: [
            createTextRun(`Student's Name: ${thesis.englishAuthor || '.....................'}`, style, {
              fontFamily: enFont,
              sizePt: 12,
              forceLtr: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.RIGHT,
          children: [
            createTextRun(`Date and Signature: ${thesis.englishYear || '.....................'}`, style, {
              fontFamily: enFont,
              sizePt: 12,
              forceLtr: true,
            }),
          ],
        })
      );
      if (thesis.englishAbstract?.trim() || thesis.englishTitle?.trim()) {
        enChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }

    if (thesis.englishAbstract?.trim()) {
      enChildren.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.LEFT,
          spacing: { before: ptToTwips(42), after: ptToTwips(12) },
          children: [
            createTextRun('Abstract:', style, {
              fontFamily: enFont,
              sizePt: 14,
              bold: true,
              color: '000000',
              forceLtr: true,
            }),
          ],
        }),
        ...thesis.englishAbstract
          .trim()
          .split(/\r?\n\r?\n/)
          .filter(Boolean)
          .map(
            (para) =>
              new Paragraph({
                bidirectional: false,
                alignment: AlignmentType.BOTH,
                indent: { firstLine: mmToTwips(5) },
                spacing: { after: ptToTwips(10), line: 340 },
                children: [
                  createTextRun(para.replace(/\r?\n/g, ' ').trim(), style, {
                    fontFamily: enFont,
                    sizePt: 12,
                    forceLtr: true,
                  }),
                ],
              })
          )
      );
      if (thesis.englishKeywords?.trim()) {
        enChildren.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.LEFT,
            indent: { firstLine: mmToTwips(5) },
            spacing: { before: ptToTwips(12), after: ptToTwips(16) },
            children: [
              createTextRun('Keywords: ', style, {
                fontFamily: enFont,
                sizePt: 12,
                bold: true,
                forceLtr: true,
              }),
              createTextRun(thesis.englishKeywords.trim(), style, {
                fontFamily: enFont,
                sizePt: 12,
                forceLtr: true,
              }),
            ],
          })
        );
      }
      if (thesis.englishTitle?.trim()) {
        enChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }

    if (thesis.englishTitle?.trim()) {
      const enExtraTopTwips = mmToTwips(Math.max(0, 30 - style.page.marginsMm.top));
      if (coverMedia) {
        const logoPx = mmToPixels96Dpi(20);
        enChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: enExtraTopTwips, after: ptToTwips(10), line: 240 },
            children: [
              new ImageRun({
                data: new Uint8Array(coverMedia.buffer),
                transformation: { width: logoPx, height: logoPx },
                type: detectImageType(coverMedia.mimeType),
              }),
            ],
          })
        );
      }

      const enTitleLines: Array<{ text: string; sizePt: number; afterPt: number }> = [
        ...(thesis.englishUniversity
          ? [{ text: thesis.englishUniversity, sizePt: 12, afterPt: 14 }]
          : []),
        ...(thesis.englishFaculty ? [{ text: thesis.englishFaculty, sizePt: 12, afterPt: 24 }] : []),
        ...(thesis.englishDegree ? [{ text: thesis.englishDegree, sizePt: 12, afterPt: 28 }] : []),
        { text: 'Title:', sizePt: 12, afterPt: 8 },
        { text: thesis.englishTitle, sizePt: 16, afterPt: 32 },
        ...(thesis.englishSupervisor
          ? [
              { text: 'Supervisor(s):', sizePt: 12, afterPt: 4 },
              { text: thesis.englishSupervisor, sizePt: 12, afterPt: 16 },
            ]
          : []),
        ...(thesis.englishAdvisor
          ? [
              { text: 'Consultant(s):', sizePt: 12, afterPt: 4 },
              { text: thesis.englishAdvisor, sizePt: 12, afterPt: 24 },
            ]
          : []),
        ...(thesis.englishAuthor
          ? [
              { text: 'By:', sizePt: 12, afterPt: 4 },
              { text: thesis.englishAuthor, sizePt: 12, afterPt: 24 },
            ]
          : []),
        ...(thesis.englishYear ? [{ text: `Year: ${thesis.englishYear}`, sizePt: 12, afterPt: 6 }] : []),
        ...(thesis.registerNumber
          ? [{ text: `Register number: ${thesis.registerNumber}`, sizePt: 12, afterPt: 0 }]
          : []),
      ];

      enTitleLines.forEach((item, idx) => {
        enChildren.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.CENTER,
            spacing: {
              before: idx === 0 && !coverMedia ? enExtraTopTwips : 0,
              after: ptToTwips(item.afterPt),
              line: 240,
            },
            children: [
              createTextRun(item.text, style, {
                fontFamily: enFont,
                sizePt: item.sizePt,
                bold: true,
                color: '000000',
                forceLtr: true,
              }),
            ],
          })
        );
      });
    }

    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSize, margin: pageMargins },
      },
      children: enChildren,
    });
  }

  if (thesis.enabled && thesis.includeBlankPages) {
    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSize, margin: pageMargins },
      },
      children: [new Paragraph({ children: [] })],
    });
  }

  const doc = new Document({
    title: cover.title || project.name,
    creator: cover.author || 'md-book',
    features: {
      updateFields: true,
    },
    evenAndOddHeaderAndFooters: style.editorial.evenAndOddHeaders,
    footnotes,
    styles: {
      default: {
        document: {
          run: {
            font: makeFontSpec(style.fonts.body),
            size: ptToHalfPoints(style.body.fontSizePt),
            rightToLeft: isRtl,
          },
          paragraph: {
            bidirectional: isRtl,
          },
        },
      },
    },
    sections,
  });

  const rawBlob = await Packer.toBlob(doc);

  return postProcessDocxBlob(rawBlob, {
    style,
    uploadedFonts: options.uploadedFonts ?? [],
    referenceTemplate: options.referenceTemplate ?? null,
  });
}
