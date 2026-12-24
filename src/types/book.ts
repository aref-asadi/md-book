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

export interface FontAsset {
  id: string;
  family: string;
  weight: 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
  style: 'normal' | 'italic';
  format: 'ttf' | 'otf' | 'woff2';
  fileName: string;
  sizeBytes: number;
  uploadedAt: string;
  /** Binary font data stored in IndexedDB */
  buffer?: ArrayBuffer;
}

export interface FontRoleMapping {
  body: string;
  heading: string;
  /** Optional Latin fallback font for English words/terms inside RTL Persian text (e.g., Times New Roman) */
  latinFallback?: string;
  monospace: string;
  footnote: string;
  caption: string;
  /** When true, uploaded TTF/OTF fonts are embedded into the output .docx */
  embedUploadedTrueType: boolean;
}

export interface PageGeometry {
  presetName: 'A4' | 'A5' | 'B5' | 'Vaziri' | 'Roghi' | 'Rahli' | 'Jibi' | 'Letter' | 'Custom';
  /** Width in millimeters */
  widthMm: number;
  /** Height in millimeters */
  heightMm: number;
  /** Enable mirror margins for two-sided book binding */
  mirrorMargins: boolean;
  marginsMm: {
    top: number;
    bottom: number;
    /** Binding / gutter side margin */
    inner: number;
    outer: number;
    headerDistance: number;
    footerDistance: number;
  };
}

export interface ParagraphTypography {
  fontSizePt: number;
  /** Multiplier, e.g. 1.5 for 1.5x line spacing */
  lineSpacing: number;
  spaceBeforePt: number;
  spaceAfterPt: number;
  /** First-line indent in millimeters (standard for books) */
  firstLineIndentMm: number;
  /** Suppress first-line indent on the first paragraph immediately after a heading */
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
  /** Hierarchical heading numbering (e.g. 1, 1.1, 1.1.1) for academic mode */
  autoNumberHeadings: boolean;
  /** Insert page break before every H1 chapter */
  chapterStartsOnNewPage: boolean;
  /** Start chapters on odd (recto) pages for double-sided print books */
  chapterStartsOnOddPage: boolean;
  /** Place H1 chapter opener on its own dedicated centered page (Alborz Thesis Appendix 19) */
  chapterTitleOnSeparatePage?: boolean;
  /** Number tables/figures/charts per chapter (e.g. جدول ۱-۱، شکل ۴-۱) instead of flat sequence */
  chapterPrefixedCaptions?: boolean;
  /** Alignment for display math blocks (`left` per Alborz §1-10, `center` default) */
  mathAlignment?: 'left' | 'center';
  /** Suppress header/footer on cover and chapter-opening pages */
  differentFirstPage: boolean;
  /** Use alternating even/odd running headers (book title vs. chapter title) */
  evenAndOddHeaders: boolean;
  /** Caption placement for tables & figures */
  tableCaptionPosition: 'above' | 'below';
  figureCaptionPosition: 'above' | 'below';
  /** Repeat header row when a table spans multiple pages */
  repeatTableHeaderRow: boolean;
  /** Persian typography/orthography normalization */
  persianOrthography: {
    enabled: boolean;
    /** Normalize Arabic ي/ك to Persian ی/ک */
    normalizeYeKaf: boolean;
    /** Remove spaces before punctuation & ensure space after */
    fixPunctuationSpacing: boolean;
    /** Convert straight quotes "..." to Persian guillemets «...» */
    convertQuotesToGuillemets: boolean;
    /** Collapse multiple spaces */
    collapseDoubleSpaces: boolean;
  };
}

export interface HeaderFooterConfig {
  showRunningHeader: boolean;
  evenHeaderText: 'bookTitle' | 'author' | 'chapterTitle' | 'custom' | 'none';
  oddHeaderText: 'bookTitle' | 'author' | 'chapterTitle' | 'custom' | 'none';
  customHeaderText?: string;
  showPageNumbers: boolean;
  pageNumberPosition: 'footerCenter' | 'footerOuter' | 'headerOuter';
  frontMatterNumberFormat: PageNumberFormat;
  mainBodyNumberFormat: PageNumberFormat;
}

export interface CitationConfig {
  style: CitationStyle;
  bibliographyHeading: string;
  /** Hanging indent for bibliography entries in mm */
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
  body: ParagraphTypography;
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
  /** If true and coverImagePath is set, render only the full-bleed cover image with no overlay text */
  fullImageOnly?: boolean;
  title: string;
  subtitle?: string;
  author: string;
  publisher?: string;
  year?: string;
  /** Virtual asset path in IndexedDB media store (e.g. "assets/cover.png") */
  coverImagePath?: string;
}

export interface FrontMatterConfig {
  /** Copyright / imprint page text */
  copyrightText?: string;
  /** Dedication page text */
  dedication?: string;
  /** Abstract (for theses / academic papers) */
  abstract?: string;
  /** Keywords (کلیدواژه‌ها) */
  keywords?: string;
  /** Translation/editing team colophon shown at the bottom of the TOC page */
  tocColophon?: string;
}

/**
 * Structured academic thesis pages (calibrated to Alborz Medical University Dey 1402 guideline).
 */
export interface ThesisConfig {
  enabled: boolean;
  includeBismillah?: boolean;
  /** Optional blank A4 page after cover and before back cover (§2-2, §2-25) */
  includeBlankPages?: boolean;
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
  includeListOfCharts?: boolean;
  /** Post-bibliography Persian sections (§2-19, §2-20, §2-21) */
  appendixMarkdown?: string;
  knowledgeTranslationMarkdown?: string;
  defenseMinutesText?: string;
  /** English back-matter pages (Appendices 13, 14, 15) */
  englishDeclaration?: string;
  englishAbstract?: string;
  englishKeywords?: string;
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
