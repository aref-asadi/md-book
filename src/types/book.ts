export type TextDirection = 'rtl' | 'ltr';
export type DocumentLanguage = 'fa' | 'en' | 'ar';
export type NumeralSystem = 'persian' | 'latin';
export type PresetCategory = 'book' | 'academic';
export type Alignment = 'left' | 'right' | 'center' | 'both';
export type TableStyleVariant = 'grid' | 'academic' | 'darkHeader';
export type CitationStyle =
  | 'apa'
  | 'chicago'
  | 'ieee'
  | 'vancouver'
  | 'persian-academic'
  | 'persian-book';
export type PageNumberFormat = 'decimal' | 'lowerRoman' | 'upperRoman' | 'persianAlpha' | 'none';

/**
 * Custom font uploaded by the user and persisted in IndexedDB.
 */
export interface FontAsset {
  id: string;
  family: string;
  weight: 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
  style: 'normal' | 'italic';
  format: 'ttf' | 'otf' | 'woff2';
  fileName: string;
  sizeBytes: number;
  uploadedAt: string;
  /** Stored as ArrayBuffer in IndexedDB (omitted when serializing lightweight metadata). */
  buffer?: ArrayBuffer;
}

export interface FontRoleMapping {
  body: string;
  heading: string;
  /** Secondary font for embedded Latin runs inside RTL documents */
  latinFallback?: string;
  monospace: string;
  footnote: string;
  caption: string;
  /** If true, embed uploaded .ttf/.otf fonts as OpenXML .odttf */
  embedUploadedTrueType: boolean;
}

export interface PageGeometry {
  presetName: 'A4' | 'A5' | 'B5' | 'Vaziri' | 'Roghi' | 'Rahli' | 'Jibi' | 'Letter' | 'Custom';
  /** Width in millimeters */
  widthMm: number;
  /** Height in millimeters */
  heightMm: number;
  /** Mirror inner/outer margins for double-sided print binding */
  mirrorMargins: boolean;
  marginsMm: {
    top: number;
    bottom: number;
    /** Spine / binding margin when mirrorMargins is true; otherwise start side */
    inner: number;
    outer: number;
    headerDistance: number;
    footerDistance: number;
  };
}

export interface ParagraphStyleSpec {
  fontSizePt: number;
  lineSpacing: number;
  spaceBeforePt: number;
  spaceAfterPt: number;
  firstLineIndentMm: number;
  /** Suppress first-line indent on the paragraph immediately following a heading */
  noIndentAfterHeading: boolean;
  alignment: Alignment;
  widowControl: boolean;
}

export interface HeadingLevelSpec {
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  alignment: Alignment;
  spaceBeforePt: number;
  spaceAfterPt: number;
  pageBreakBefore: boolean;
  keepNext: boolean;
  keepLines: boolean;
  colorHex?: string;
}

export interface EditorialRules {
  /** Automatically number headings (e.g., 1., 1.1., 1.1.1.) — standard in academic mode */
  autoNumberHeadings: boolean;
  /** Insert page break before every H1 chapter */
  chapterStartsOnNewPage: boolean;
  /** Start chapters on odd (recto) pages for double-sided print books */
  chapterStartsOnOddPage: boolean;
  /** Place H1 chapter opener on its own dedicated centered page (Alborz Thesis Appendix 19) */
  chapterTitleOnSeparatePage?: boolean;
  /** Number tables/figures per chapter (e.g. جدول ۱-۱، شکل ۴-۱) instead of flat sequence */
  chapterPrefixedCaptions?: boolean;
  /** Suppress header/footer on cover and chapter-opening pages */
  differentFirstPage: boolean;
  /** Use alternating even/odd running headers (book title vs. chapter title) */
  evenAndOddHeaders: boolean;
  /** Placement of captions */
  tableCaptionPosition: 'above' | 'below';
  figureCaptionPosition: 'above' | 'below';
  /** Repeat table header row across page breaks */
  repeatTableHeaderRow: boolean;
  /** Persian orthography & typographic cleanup */
  persianOrthography: {
    enabled: boolean;
    normalizeYeKaf: boolean;
    fixPunctuationSpacing: boolean;
    convertQuotesToGuillemets: boolean;
    collapseDoubleSpaces: boolean;
  };
}

export interface HeaderFooterConfig {
  showRunningHeader: boolean;
  evenHeaderText: 'bookTitle' | 'chapterTitle' | 'author' | 'custom' | 'none';
  oddHeaderText: 'chapterTitle' | 'bookTitle' | 'author' | 'custom' | 'none';
  customHeaderText?: string;
  showPageNumbers: boolean;
  pageNumberPosition: 'footerCenter' | 'footerOuter' | 'headerOuter';
  frontMatterNumberFormat: PageNumberFormat;
  mainBodyNumberFormat: PageNumberFormat;
}

export interface CitationConfig {
  style: CitationStyle;
  bibliographyHeading: string;
  hangingIndentMm: number;
  footnoteFontSizePt: number;
  footnoteLineSpacing: number;
}

export interface BookStyleConfig {
  direction: TextDirection;
  language: DocumentLanguage;
  numerals: NumeralSystem;
  page: PageGeometry;
  fonts: FontRoleMapping;
  body: ParagraphStyleSpec;
  headings: {
    h1: HeadingLevelSpec;
    h2: HeadingLevelSpec;
    h3: HeadingLevelSpec;
    h4: HeadingLevelSpec;
  };
  captionFontSizePt: number;
  tableFontSizePt: number;
  /** Visual table border/header preset: grid (full borders), academic (3-line horizontal only), darkHeader (modern dark header) */
  tableStyle?: TableStyleVariant;
  codeFontSizePt: number;
  blockquoteIndentMm: number;
  editorial: EditorialRules;
  headerFooter: HeaderFooterConfig;
  citations: CitationConfig;
}

export interface TypographyPreset {
  id: string;
  name: string;
  localizedName: string;
  category: PresetCategory;
  description: string;
  config: BookStyleConfig;
}

export interface CoverConfig {
  enabled: boolean;
  /** If true and coverImagePath is set, render only the full-bleed cover image with no overlay text (StartupLab book style) */
  fullImageOnly?: boolean;
  title: string;
  subtitle?: string;
  author: string;
  publisher?: string;
  year?: string;
  /** Virtual path in IndexedDB media store (e.g., "assets/cover.jpg") */
  coverImagePath?: string;
}

export interface FrontMatterConfig {
  /** Colophon / copyright page (صفحه شناسنامه) */
  copyrightText?: string;
  /** Dedication page (تقدیم‌نامه) */
  dedication?: string;
  /** Abstract (چکیده) — commonly used in academic theses & papers */
  abstract?: string;
  /** Keywords (کلیدواژه‌ها) */
  keywords?: string;
  /** Translation/editing team colophon shown at the bottom of the TOC page (StartupLab book style) */
  tocColophon?: string;
}

/**
 * Structured academic thesis pages (calibrated to Alborz Medical University Dey 1402 guideline).
 */
export interface ThesisConfig {
  enabled: boolean;
  includeBismillah?: boolean;
  /** Optional calligraphy image path in IndexedDB media store for Bismillah page */
  bismillahImagePath?: string;
  /** Optional student signature image path in IndexedDB media store for Declaration & Copyright pages */
  signatureImagePath?: string;
  university?: string;
  faculty?: string;
  degree?: string;
  supervisor?: string;
  advisor?: string;
  registerNumber?: string;
  declarationText?: string;
  copyrightRulesText?: string;
  acknowledgements?: string;
  /** One entry per line: `SYMBOL | Full description` */
  abbreviations?: string;
  includeListOfTables?: boolean;
  includeListOfFigures?: boolean;
  /** English back-matter pages */
  englishAbstract?: string;
  englishKeywords?: string;
  englishDeclaration?: string;
  englishTitle?: string;
  englishUniversity?: string;
  englishFaculty?: string;
  englishDegree?: string;
  englishSupervisor?: string;
  englishAdvisor?: string;
  englishAuthor?: string;
  englishYear?: string;
}

export interface BookProject {
  id: string;
  name: string;
  updatedAt: string;
  markdown: string;
  bibtex: string;
  cover: CoverConfig;
  frontMatter?: FrontMatterConfig;
  thesis?: ThesisConfig;
  activePresetId: string;
  style: BookStyleConfig;
}
