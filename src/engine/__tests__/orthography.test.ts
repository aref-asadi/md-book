import { describe, expect, it } from 'vitest';
import {
  formatNumber,
  normalizeTextSegment,
  toLatinDigits,
  toPersianDigits,
} from '../orthography';
import { getPresetById } from '../../presets';

describe('orthography engine', () => {
  it('converts between Persian and Latin numerals accurately', () => {
    expect(toPersianDigits('Chapter 1405, page 23')).toBe('Chapter ۱۴۰۵, page ۲۳');
    expect(toLatinDigits('فصل ۱۴۰۵ صفحه ٢٣')).toBe('فصل 1405 صفحه 23');
    expect(formatNumber(42, 'persian')).toBe('۴۲');
    expect(formatNumber('۴۲', 'latin')).toBe('42');
  });

  it('normalizes Arabic ye/kaf, quotes to guillemets, punctuation spacing, and digits', () => {
    const style = getPresetById('book-persian-vaziri').config;
    const raw = 'اين كتاب  "فوق العاده"  است ،اما فصل 2 بهتر بود .';
    const result = normalizeTextSegment(raw, style);
    expect(result).toBe('این کتاب «فوق العاده» است، اما فصل ۲ بهتر بود.');
  });

  it('respects disabled orthography rules (English presets)', () => {
    const style = getPresetById('book-english-trade').config;
    const raw = 'He said "Hello",   in 2026.';
    const result = normalizeTextSegment(raw, style);
    expect(result).toBe('He said "Hello", in 2026.');
  });
});
