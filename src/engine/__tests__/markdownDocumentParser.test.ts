import { describe, expect, it } from 'vitest';
import { parseMarkdownDocument } from '../markdownDocumentParser';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('Markdown-First document parser', () => {
  it('parses YAML frontmatter, official Alborz defaults, structural blocks, and embedded JSON references', () => {
    const preset = getPresetById('academic-alborz-thesis');
    const project: BookProject = {
      id: 'md-first-test',
      name: 'پایان‌نامه تست',
      updatedAt: '2026-12-23T00:00:00Z',
      activePresetId: preset.id,
      style: structuredClone(preset.config),
      cover: { enabled: false, title: '', author: '' },
      bibtex: '',
      markdown: `---
preset: academic-alborz-thesis
title: بررسی اثر دارویی
author: عارف اسدی
year: بهمن ۱۴۰۵
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده داروسازی
degree: دکتری عمومی داروسازی
supervisor: دکتر رضایی
bismillah: assets/bismillah.png
signature: assets/sig.png
declaration: default
copyright: default
en_declaration: default
lot: auto
lof: auto
loc: auto
en_title: Pharmacological Effect Study
en_faculty: Faculty of Pharmacy
en_consultant: Dr. Mohammadi
---

:::abstract
متن چکیده فارسی.
کلمات کلیدی: داروسازی؛ بالینی
:::

:::abbreviations
SD | Standard Deviation
CV | Coefficient of Variation
:::

:::appendix
پرسشنامه پژوهش در این بخش آمده است.
:::

# فصل اول: مقدمه

متن اصلی با ارجاع [@ref1].

\`\`\`references
[
  {
    "key": "ref1",
    "type": "article",
    "author": "Smith, John",
    "title": "Sample Paper",
    "journal": "Nature",
    "year": "2024"
  }
]
\`\`\`
`,
    };

    const parsed = parseMarkdownDocument(project, true);
    expect(parsed.cover.enabled).toBe(true);
    expect(parsed.cover.title).toBe('بررسی اثر دارویی');
    expect(parsed.thesis.enabled).toBe(true);
    expect(parsed.thesis.university).toBe('دانشگاه علوم پزشکی البرز');
    expect(parsed.thesis.bismillahImagePath).toBe('assets/bismillah.png');
    expect(parsed.thesis.signatureImagePath).toBe('assets/sig.png');
    expect(parsed.thesis.declarationText).toContain('اینجانب عارف اسدی');
    expect(parsed.thesis.copyrightRulesText).toContain('کلیه حقوق معنوی این اثر');
    expect(parsed.thesis.englishDeclaration).toContain('Faculty of Pharmacy');
    expect(parsed.thesis.englishAdvisor).toBe('Dr. Mohammadi');
    expect(parsed.thesis.appendixMarkdown).toContain('پرسشنامه پژوهش');
    expect(parsed.frontMatter.abstract).toBe('متن چکیده فارسی.');
    expect(parsed.frontMatter.keywords).toBe('داروسازی؛ بالینی');
    expect(parsed.lotMode).toBe('auto');
    expect(parsed.lofMode).toBe('auto');
    expect(parsed.locMode).toBe('auto');
    expect(parsed.embeddedReferences).toContain('"ref1"');
    expect(parsed.bodyMarkdown).not.toContain(':::appendix');
    expect(parsed.bodyMarkdown).not.toContain('```references');
    expect(parsed.bodyMarkdown).toContain('# فصل اول: مقدمه');
  });
});
