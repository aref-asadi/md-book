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
