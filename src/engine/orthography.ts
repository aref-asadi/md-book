import type { BookStyleConfig, NumeralSystem } from '../types/book';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function toLatinDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function formatNumber(value: number | string, system: NumeralSystem): string {
  const str = String(value);
  return system === 'persian' ? toPersianDigits(str) : toLatinDigits(str);
}

const JOINED_MI_VERB_STEMS =
  '(?:شود|شوند|شوم|شویم|شوی|شوید|شد|شدند|شدم|شدیم|شدی|شدید' +
  '|کند|کنند|کنم|کنیم|کنی|کنید|کرد|کردند|کردم|کردیم|کردی|کردید' +
  '|تواند|توانند|توانم|توانیم|توانی|توانید|توانست|توانستند|توانستم|توانستیم' +
  '|خواهد|خواهند|خواهم|خواهیم|خواهی|خواهید|خواست|خواستند' +
  '|دهد|دهند|دهم|دهیم|دهی|دهید|داد|دادند|دادم|دادیم' +
  '|گوید|گویند|گویم|گوییم|گویی|گویید|گفت|گفتند|گفتم|گفتیم' +
  '|گیرد|گیرند|گیرم|گیریم|گیری|گیرید|گرفت|گرفتند|گرفتم|گرفتیم' +
  '|بیند|بینند|بینم|بینیم|بینی|بینید|دید|دیدند|دیدم|دیدیم' +
  '|داند|دانند|دانم|دانیم|دانی|دانید|دانست|دانستند|دانستم|دانستیم' +
  '|یابد|یابند|یابم|یابیم|یابی|یابید|یافت|یافتند' +
  '|کشد|کشند|کشم|کشیم|کشی|کشید|کشیدند' +
  '|رود|روند|روم|رویم|روی|روید|رفت|رفتند|رفتم|رفتیم' +
  '|آید|آیند|آیم|آییم|آیی|آیید|آمد|آمدند|آمدم|آمدیم' +
  '|آورد|آورند|آورم|آوریم|آوری|آورید' +
  '|گذارد|گذارند|گذشت|گذرند|گذرد' +
  '|سازد|سازند|ساخت|ساختند' +
  '|برد|برند|برم|بریم|بری|برید|بردند' +
  '|ماند|مانند|مانم|مانیم|ماندند' +
  '|نویسد|نویسند|نوشت|نوشتند' +
  '|پندارد|پندارند|پنداشت|پنداشتند' +
  '|کوشد|کوشند|کوشید|کوشیدند' +
  '|خواند|خوانند|خواندم|خواندند' +
  '|افزاید|افزایند|افزود|افزودند' +
  '|انجامد|انجامند|انجامید' +
  '|پذیرد|پذیرند|پذیرفت|پذیرفتند' +
  '|ستود|ستاید|ستایند' +
  '|پردازد|پردازند|پرداخت|پرداختند)';

const JOINED_MI_RE = new RegExp(
  `(^|[\\s(«\\[،؛:.!؟\\-–—])(ن?می)(${JOINED_MI_VERB_STEMS})(?=$|[\\s)»\\]،؛:.!؟\\-–—])`,
  'g'
);

/**
 * Normalizes Persian ZWNJ (نیم‌فاصله) for `می‌` / `نمی‌` verb prefixes.
 */
export function normalizePersianZwnj(text: string): string {
  // 1. Space after `می` / `نمی` before a Persian letter -> ZWNJ
  let out = text.replace(
    /(^|[\s(«\[،؛:.!؟\-–—])(ن?می) +([\u0621-\u06CC])/g,
    '$1$2\u200C$3'
  );
  // 2. High-frequency joined forms (`میشود` -> `می‌شود`, `نمیتواند` -> `نمی‌تواند`)
  out = out.replace(JOINED_MI_RE, '$1$2\u200C$3');
  return out;
}

/**
 * Applies Persian orthography normalization to plain prose text segments
 * (never run on code blocks, URLs, or citation keys).
 */
export function normalizeTextSegment(text: string, style: BookStyleConfig): string {
  let out = text;
  const rules = style.editorial.persianOrthography;

  if (rules.enabled) {
    if (rules.normalizeYeKaf) {
      out = out.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه');
    }

    if (style.language === 'fa') {
      out = normalizePersianZwnj(out);
    }

    if (rules.convertQuotesToGuillemets) {
      out = out.replace(/"([^"\n]+)"/g, '«$1»');
    }

    if (rules.fixPunctuationSpacing) {
      // Remove spaces before Persian/standard punctuation marks
      out = out.replace(/\s+([،؛:.!؟])/g, '$1');
      // Ensure single space after punctuation when followed by a word character
      out = out.replace(/([،؛.!؟])(?=[^\s»)\]}0-9۰-۹])/g, '$1 ');
    }

    if (rules.collapseDoubleSpaces) {
      out = out.replace(/[ \t]{2,}/g, ' ');
    }
  } else if (rules.collapseDoubleSpaces) {
    out = out.replace(/[ \t]{2,}/g, ' ');
  }

  if (style.numerals === 'persian') {
    out = toPersianDigits(out);
  }

  return out;
}
