import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { compileProjectToDocx } from '../docxCompiler';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('DOCX compiler OpenXML output', () => {
  it('generates valid OpenXML with mirrorMargins, SEQ captions, multi-paragraph footnotes, and zero LRI/PDI isolates', async () => {
    const thesisPreset = getPresetById('academic-alborz-thesis');
    const project: BookProject = {
      id: 'test-thesis',
      name: 'پایان‌نامه آزمایشی',
      updatedAt: '2026-12-23T00:00:00Z',
      activePresetId: thesisPreset.id,
      style: structuredClone(thesisPreset.config),
      cover: {
        enabled: true,
        title: 'بررسی اثر هم‌افزایی آنتی‌بیوتیکی',
        author: 'عارف اسدی',
        year: 'دی ۱۴۰۲',
      },
      thesis: {
        enabled: true,
        includeBismillah: true,
        university: 'دانشگاه علوم پزشکی البرز',
        includeListOfTables: true,
        includeListOfFigures: true,
      },
      bibtex: '',
      markdown: [
        '# فصل اول: مقدمه',
        '',
        'این متن شامل اصطلاح لاتین (Minimum Inhibitory Concentration) و ارجاع به [@tbl:res] و پانوشت[^1] است.',
        '',
        'جدول: نتایج آزمایشگاهی {#tbl:res}',
        '| نمونه | نتیجه |',
        '|---|---|',
        '| A1 | مثبت |',
        '',
        '[^1]: پاراگراف اول پانوشت آزمایشی.',
        '',
        '    پاراگراف دوم پانوشت آزمایشی.',
      ].join('\n'),
    };

    const blob = await compileProjectToDocx(project, [], { includeToc: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());

    const docXml = await zip.file('word/document.xml')?.async('string');
    const settingsXml = await zip.file('word/settings.xml')?.async('string');
    const footnotesXml = await zip.file('word/footnotes.xml')?.async('string');

    expect(docXml).toBeTruthy();
    expect(docXml).toContain('SEQ جدول');
    expect(docXml).toContain('جدول ۱-۱');
    expect(docXml).toContain('نتایج آزمایشگاهی');
    // Ensure no visible Unicode isolate markers leak into Word
    expect(docXml).not.toContain('\u2066');
    expect(docXml).not.toContain('\u2069');

    expect(settingsXml).toContain('<w:mirrorMargins/>');

    expect(footnotesXml).toBeTruthy();
    expect(footnotesXml).toContain('پاراگراف اول پانوشت آزمایشی');
    expect(footnotesXml).toContain('پاراگراف دوم پانوشت آزمایشی');
  });
});
