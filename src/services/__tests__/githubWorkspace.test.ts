import { describe, expect, it } from 'vitest';
import {
  BOOK_TRANSLATION_TONES,
  buildBookChapterFileNames,
  buildBookMetaMd,
  buildBookTaskMd,
  buildResearchMetaMd,
  buildResearchTaskMd,
  buildShortAgentPrompt,
  buildTaskMdFromExistingProject,
  DEFAULT_GITHUB_CONFIG,
  DOCLING_BATCH_COMMAND,
  groupTreeEntriesIntoProjects,
  listAllProjectFiles,
  listProjectTextFiles,
  slugifyProjectName,
} from '../githubWorkspace';

describe('githubWorkspace service', () => {
  it('builds clean -en.md source and matching output chapter file names without double numeric prefixes', () => {
    expect(buildBookChapterFileNames(1, '01-single-chapter.md')).toEqual({
      sourceFileName: '01-single-chapter-en.md',
      targetMdFileName: '01-single-chapter.md',
    });

    expect(buildBookChapterFileNames(1, '01-single-chapter-en.md')).toEqual({
      sourceFileName: '01-single-chapter-en.md',
      targetMdFileName: '01-single-chapter.md',
    });

    expect(buildBookChapterFileNames(2, 'Intro Chapter.md')).toEqual({
      sourceFileName: '02-intro-chapter-en.md',
      targetMdFileName: '02-intro-chapter.md',
    });
  });

  it('groups GitHub tree paths into projects, excludes glossary.md from Word output, and tracks allPaths for deletion', () => {
    const paths = [
      'workspace/README.md',
      'workspace/alpha-book/TASK.md',
      'workspace/alpha-book/glossary.md',
      'workspace/alpha-book/00-meta.md',
      'workspace/alpha-book/chapters/10-ch10.md',
      'workspace/alpha-book/chapters/02-ch02.md',
      'workspace/alpha-book/chapters/01-intro.md',
      'workspace/alpha-book/sources/01-intro-en.md',
      'workspace/alpha-book/sources/02-ch02-en.md',
      'workspace/alpha-book/assets/cover.jpg',
      'workspace/alpha-book/assets/fig1.png',
      'workspace/bio-thesis/00-meta.md',
      'workspace/bio-thesis/chapters/01-introduction.md',
      'workspace/bio-thesis/references.json',
      'workspace/bio-thesis/TASK.md',
    ];

    const projects = groupTreeEntriesIntoProjects(paths);
    expect(projects).toHaveLength(2);

    const book = projects.find((p) => p.slug === 'alpha-book')!;
    expect(book.hasTaskFile).toBe(true);
    expect(book.taskPath).toBe('workspace/alpha-book/TASK.md');
    expect(book.glossaryPath).toBe('workspace/alpha-book/glossary.md');
    expect(book.allPaths).toHaveLength(10);
    // glossary.md must NEVER be concatenated into Word output
    expect(book.outputMdPaths.some((p) => p.endsWith('glossary.md'))).toBe(false);

    const allBookFiles = listAllProjectFiles(book);
    expect(allBookFiles.some((f) => f.relPath === 'glossary.md' && f.category === 'glossary')).toBe(true);
    expect(allBookFiles.some((f) => f.relPath === 'assets/cover.jpg' && f.category === 'asset')).toBe(true);

    const bookTextFiles = listProjectTextFiles(book);
    expect(bookTextFiles.map((f) => f.relPath)).toEqual([
      'TASK.md',
      'glossary.md',
      '00-meta.md',
      'chapters/01-intro.md',
      'chapters/02-ch02.md',
      'chapters/10-ch10.md',
      'sources/01-intro-en.md',
      'sources/02-ch02-en.md',
    ]);

    const thesis = projects.find((p) => p.slug === 'bio-thesis')!;
    expect(thesis.refPath).toBe('workspace/bio-thesis/references.json');
    expect(thesis.allPaths).toHaveLength(4);
    expect(listProjectTextFiles(thesis).some((f) => f.category === 'ref')).toBe(true);
  });

  it('regenerates up-to-date TASK.md with tone override and locks 00-meta.md for books', () => {
    expect(BOOK_TRANSLATION_TONES).toHaveLength(3);

    const [book] = groupTreeEntriesIntoProjects([
      'workspace/liberty/00-meta.md',
      'workspace/liberty/sources/01-single-chapter-en.md',
      'workspace/liberty/assets/cover.jpeg',
      'workspace/liberty/assets/fig1.png',
    ]);
    const bookMeta = `---\npreset: book-startuplab-editorial\ntitle: چپ و راست\nauthor: موری راتبارد\ntranslation_tone: analytical\n---`;
    const regenDefault = buildTaskMdFromExistingProject(book, bookMeta, DEFAULT_GITHUB_CONFIG);
    expect(regenDefault).toContain('فکری و تحلیلی');
    expect(regenDefault).toContain('فایل `00-meta.md` کاملاً قفل و نهایی است');
    expect(regenDefault).toContain('glossary.md');
    expect(regenDefault).toContain('کامل و بدون حذفیات');

    const regenModern = buildTaskMdFromExistingProject(
      book,
      bookMeta,
      DEFAULT_GITHUB_CONFIG,
      'modern-business'
    );
    expect(regenModern).toContain('کسب‌وکار و مدرن');
    expect(regenModern).toContain('ژورنالیستی');

    const [thesis] = groupTreeEntriesIntoProjects([
      'workspace/my-thesis/00-meta.md',
      'workspace/my-thesis/sources/proposal.md',
      'workspace/my-thesis/sources/materials/01-results.md',
      'workspace/my-thesis/assets/chart1.png',
    ]);
    const thesisMeta = `---\npreset: academic-alborz-thesis\ntitle: my-thesis\n---`;
    const regenThesisTask = buildTaskMdFromExistingProject(thesis, thesisMeta, DEFAULT_GITHUB_CONFIG);
    expect(regenThesisTask).toContain('# مأموریت نگارش گزارش پایان‌نامه: my-thesis');
    expect(regenThesisTask).toContain('sources/proposal.md');
    expect(regenThesisTask).toContain('sources/materials/01-results.md');
    expect(regenThesisTask).toContain('assets/chart1.png');
  });

  it('builds Markdown-only Book & Proposal-driven Research TASK.md with -en.md to .md mapping and locked 00-meta.md', () => {
    expect(DOCLING_BATCH_COMMAND).toContain('docling .');
    expect(DOCLING_BATCH_COMMAND).toContain('--output .');
    expect(slugifyProjectName('More Money Than God!')).toBe('more-money-than-god');

    const bookMeta = buildBookMetaMd({
      title: 'پول بیشتر از خدا',
      author: 'سباستین ملابی',
      coverAssetPath: 'assets/cover.jpg',
      translationTone: 'narrative',
    });
    expect(bookMeta).toContain('preset: book-startuplab-editorial');
    expect(bookMeta).toContain('cover_image: assets/cover.jpg');
    expect(bookMeta).toContain('translation_tone: narrative');

    const bookTask = buildBookTaskMd({
      slug: 'more-money-than-god',
      title: 'پول بیشتر از خدا',
      translationTone: 'narrative',
      chapters: [
        {
          index: 1,
          label: 'single chapter',
          sourceFileName: '01-single-chapter-en.md',
          targetMdFileName: '01-single-chapter.md',
        },
      ],
      assetFileNames: ['fig1.png'],
      repoCfg: DEFAULT_GITHUB_CONFIG,
    });
    expect(bookTask).toContain('روایی و عمومی');
    expect(bookTask).toContain('sources/01-single-chapter-en.md');
    expect(bookTask).toContain('chapters/01-single-chapter.md');
    expect(bookTask).toContain('به هیچ وجه `00-meta.md` را ویرایش');
    expect(bookTask).not.toMatch(/\.pdf/i);
    expect(bookTask).toContain('assets/fig1.png');

    const resMeta = buildResearchMetaMd({ slug: 'my-thesis' });
    expect(resMeta).toContain('preset: academic-alborz-thesis');

    const resTask = buildResearchTaskMd({
      slug: 'my-thesis',
      proposalFileName: 'proposal.md',
      materialFileNames: ['01-spss-output.md', '02-lab-results.csv'],
      assetFileNames: ['chart1.png'],
      repoCfg: DEFAULT_GITHUB_CONFIG,
    });
    expect(resTask).toContain('ملاک نهایی');
    expect(resTask).toContain('sources/proposal.md');
    expect(resTask).toContain('sources/materials/01-spss-output.md');
    expect(resTask).toContain('assets/chart1.png');
    expect(resTask).toContain('references.json');
    expect(resTask).not.toMatch(/\.pdf/i);

    const prompt = buildShortAgentPrompt(DEFAULT_GITHUB_CONFIG, 'my-thesis');
    expect(prompt).toContain('contrarianist/md-book');
    expect(prompt).toContain('aref-asadi/md-book');
    expect(prompt).toContain('00-meta.md');
  });
});
