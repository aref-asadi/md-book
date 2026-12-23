import { describe, expect, it } from 'vitest';
import { extractEditorialBlocks, parseAbbreviations } from '../editorialBlocks';
import { extractOutlineItems } from '../../components/DocumentOutline';
import { parsePresetJson } from '../../services/presetTransfer';
import { getPresetById } from '../../presets';

describe('editorial blocks, outline & preset transfer', () => {
  it('extracts :::part, :::epigraph, and :::summary containers cleanly', () => {
    const md = [
      ':::part بخش اول',
      'پارادوکس رفاه',
      ':::',
      '',
      ':::epigraph',
      'نوآوری واقعی بازار جدید می‌سازد.',
      '— کلیتون کریستنسن',
      ':::',
      '',
      ':::summary خلاصه ایده',
      'نوآوری‌های بازارساز موتور اصلی توسعه پایدار هستند.',
      ':::',
    ].join('\n');

    const { markdownWithTokens, blocks } = extractEditorialBlocks(md);
    expect(blocks.size).toBe(3);
    const values = Array.from(blocks.values());
    expect(values[0]).toEqual({ kind: 'part', title: 'بخش اول', body: 'پارادوکس رفاه' });
    expect(values[1].kind).toBe('epigraph');
    expect(values[2]).toEqual({
      kind: 'summary',
      title: 'خلاصه ایده',
      body: 'نوآوری‌های بازارساز موتور اصلی توسعه پایدار هستند.',
    });
    expect(markdownWithTokens).toContain('<!-- MDBOOK_BLOCK_1 -->');
  });

  it('parses abbreviation lines with pipe or colon separators', () => {
    const rows = parseAbbreviations('MIC | Minimum Inhibitory Concentration\nDNA: Deoxyribonucleic Acid');
    expect(rows).toEqual([
      { symbol: 'MIC', meaning: 'Minimum Inhibitory Concentration' },
      { symbol: 'DNA', meaning: 'Deoxyribonucleic Acid' },
    ]);
  });

  it('extracts document outline while ignoring frontmatter and fenced code blocks', () => {
    const md = [
      '---',
      'title: کتاب نمونه',
      '---',
      '',
      ':::part بخش اول',
      'مبانی',
      ':::',
      '# فصل اول: شروع',
      '```bash',
      '# این یک کامنت داخل کد است نه تیتر',
      '```',
      '## زیربخش ۱',
      '### جزئیات',
    ].join('\n');

    const items = extractOutlineItems(md);
    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({ level: 0, text: 'بخش اول: مبانی', previewHeadingIndex: -1 });
    expect(items[1]).toMatchObject({ level: 1, text: 'فصل اول: شروع', previewHeadingIndex: 0 });
    expect(items[2]).toMatchObject({ level: 2, text: 'زیربخش ۱', previewHeadingIndex: 1 });
    expect(items[3]).toMatchObject({ level: 3, text: 'جزئیات', previewHeadingIndex: 2 });
  });

  it('round-trips portable .mdbook-preset.json and rejects malformed JSON', () => {
    const preset = getPresetById('book-persian-vaziri');
    const json = JSON.stringify({
      schema: 'md-book-preset/v1',
      exportedAt: '2026-12-23T00:00:00Z',
      preset,
    });
    const parsed = parsePresetJson(json, 'vaziri.mdbook-preset.json');
    expect(parsed.localizedName).toBe(preset.localizedName);
    expect(parsed.config.page.widthMm).toBe(170);

    expect(() => parsePresetJson('{"hello":"world"}', 'bad.json')).toThrow();
  });
});
