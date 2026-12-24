import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { compileProjectToDocx } from '../docxCompiler';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('DOCX compiler OpenXML output', () => {
  it('generates Alborz Dey 1402 compliant OpenXML with RLM SEQ captions, tab-stopped TOC headers, auto-LTR English paragraphs, compact/LTR tables, and Declaration->Abstract->Title order', async () => {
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
      bibtex: '',
      markdown: [
        '---',
        'preset: academic-alborz-thesis',
        'title: بررسی اثر هم‌افزایی آنتی‌بیوتیکی',
        'author: عارف اسدی',
        'university: دانشگاه علوم پزشکی البرز',
        'bismillah: true',
        'declaration: default',
        'en_declaration: default',
        'en_title: Synergistic Antibiotic Study',
        'en_consultant: Dr. Karimi',
        'toc: true',
        'lot: auto',
        'lof: auto',
        'loc: auto',
        '---',
        '',
        ':::english-abstract',
        'This study evaluates synergistic effects.',
        'Keywords: Antibiotic, Synergy',
        ':::',
        '',
        '# فصل اول: مقدمه',
        '',
        'این متن شامل اصطلاح لاتین (Berberis vulgaris) و ارجاع به [@tbl:res] و پانوشت[^1] است.',
        '',
        'This standalone English sentence should automatically be rendered LTR in Word.',
        '',
        'جدول: نتایج آزمایشگاهی {#tbl:res ltr compact}',
        '| Sample | Result |',
        '|---|---|',
        '| A1 | Positive |',
        'پانویس جدول: نتایج بر اساس آزمون استاندارد است.',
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
    expect(docXml).toContain('۱-\u200F');
    expect(docXml).toContain('جدول ۱-۱');
    expect(docXml).toContain('نتایج آزمایشگاهی');
    expect(docXml).toContain('نتایج بر اساس آزمون استاندارد است');
    expect(docXml).toContain('Berberis vulgaris');
    // Tab-stopped TOC/LOT headers (`عنوان` + tab + `صفحه`)
    expect(docXml).toContain('فهرست جداول');
    expect(docXml).toContain('صفحه');
    expect(docXml).toContain('<w:tab w:val="right"');
    // Auto LOF & LOC omitted when 0 figures/charts exist
    expect(docXml).not.toContain('فهرست شکل‌ها');
    expect(docXml).not.toContain('فهرست نمودارها');
    // English back-matter order: Declaration MUST appear before Abstract, and Consultant(s) used
    expect(docXml!.indexOf('Declaration')).toBeGreaterThan(-1);
    expect(docXml!.indexOf('Abstract:')).toBeGreaterThan(docXml!.indexOf('Declaration'));
    expect(docXml).toContain('Consultant(s):');
    // Ensure no visible Unicode isolate markers leak into Word
    expect(docXml).not.toContain('\u2066');
    expect(docXml).not.toContain('\u2069');

    expect(settingsXml).toContain('<w:mirrorMargins/>');

    expect(footnotesXml).toBeTruthy();
    expect(footnotesXml).toContain('پاراگراف اول پانوشت آزمایشی');
    expect(footnotesXml).toContain('پاراگراف دوم پانوشت آزمایشی');
  });
});
