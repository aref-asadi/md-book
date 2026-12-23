import { describe, expect, it } from 'vitest';
import { parseMarkdownDocument } from '../markdownDocumentParser';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('Markdown-First document parser', () => {
  it('parses YAML frontmatter, structural thesis blocks, and embedded JSON references', () => {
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
supervisor: دکتر رضایی
bismillah: assets/bismillah.png
signature: assets/sig.png
lot: auto
lof: auto
en_title: Pharmacological Effect Study
---

:::declaration
اینجانب اصالت این پژوهش را تأیید می‌کنم.
:::

:::abstract
متن چکیده فارسی.
کلیدواژه‌ها: داروسازی؛ بالینی
:::

:::abbreviations
MIC | Minimum Inhibitory Concentration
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
    expect(parsed.thesis.declarationText).toBe('اینجانب اصالت این پژوهش را تأیید می‌کنم.');
    expect(parsed.frontMatter.abstract).toBe('متن چکیده فارسی.');
    expect(parsed.frontMatter.keywords).toBe('داروسازی؛ بالینی');
    expect(parsed.thesis.abbreviations).toContain('MIC | Minimum Inhibitory Concentration');
    expect(parsed.lotMode).toBe('auto');
    expect(parsed.lofMode).toBe('auto');
    expect(parsed.embeddedReferences).toContain('"ref1"');
    expect(parsed.bodyMarkdown).not.toContain(':::declaration');
    expect(parsed.bodyMarkdown).not.toContain('```references');
    expect(parsed.bodyMarkdown).toContain('# فصل اول: مقدمه');
  });
});
