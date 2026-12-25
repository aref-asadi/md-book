import { describe, expect, it } from 'vitest';
import {
  buildBookMetaMd,
  buildBookTaskMd,
  buildResearchMetaMd,
  buildResearchTaskMd,
  groupTreeEntriesIntoProjects,
  slugifyProjectName,
} from '../githubWorkspace';

describe('githubWorkspace service', () => {
  it('groups GitHub tree paths into projects, sorts chapters numerically, and excludes sources/ and TASK.md', () => {
    const paths = [
      'workspace/README.md',
      'workspace/PROMPT_PUBLAB.md',
      'workspace/alpha-book/TASK.md',
      'workspace/alpha-book/00-meta.md',
      'workspace/alpha-book/chapters/10-ch10.md',
      'workspace/alpha-book/chapters/02-ch02.md',
      'workspace/alpha-book/chapters/01-intro.md',
      'workspace/alpha-book/sources/01-intro.pdf',
      'workspace/alpha-book/sources/02-ch02.md',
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
    expect(book.sourcePaths).toEqual([
      'workspace/alpha-book/sources/01-intro.pdf',
      'workspace/alpha-book/sources/02-ch02.md',
    ]);
    expect(book.assetPaths).toEqual([
      'workspace/alpha-book/assets/cover.jpg',
      'workspace/alpha-book/assets/fig1.png',
    ]);
    expect(book.outputMdPaths).toEqual([
      'workspace/alpha-book/00-meta.md',
      'workspace/alpha-book/chapters/01-intro.md',
      'workspace/alpha-book/chapters/02-ch02.md',
      'workspace/alpha-book/chapters/10-ch10.md',
    ]);

    const thesis = projects.find((p) => p.slug === 'bio-thesis')!;
    expect(thesis.refPath).toBe('workspace/bio-thesis/references.json');
    expect(thesis.outputMdPaths).toEqual([
      'workspace/bio-thesis/00-meta.md',
      'workspace/bio-thesis/chapters/01-introduction.md',
    ]);
  });

  it('builds goal-oriented Book & Research TASK.md and 00-meta.md cleanly', () => {
    expect(slugifyProjectName('More Money Than God!')).toBe('more-money-than-god');

    const bookMeta = buildBookMetaMd({
      title: 'پول بیشتر از خدا',
      author: 'سباستین ملابی',
      coverAssetPath: 'assets/cover.jpg',
    });
    expect(bookMeta).toContain('preset: book-startuplab-editorial');
    expect(bookMeta).toContain('cover_image: assets/cover.jpg');

    const bookTask = buildBookTaskMd({
      slug: 'more-money-than-god',
      title: 'پول بیشتر از خدا',
      chapters: [
        {
          index: 1,
          label: 'مقدمه',
          sourceFileName: '01-intro.pdf',
          targetMdFileName: '01-intro.md',
        },
      ],
    });
    expect(bookTask).toContain('sources/01-intro.pdf');
    expect(bookTask).toContain('chapters/01-intro.md');

    const resMeta = buildResearchMetaMd({ title: 'پژوهش آزمایشی', university: 'دانشگاه البرز' });
    expect(resMeta).toContain('preset: academic-alborz-thesis');

    const resTask = buildResearchTaskMd({
      slug: 'my-research',
      title: 'پژوهش آزمایشی',
      sourceFileNames: ['paper1.pdf'],
    });
    expect(resTask).toContain('chapters/01-introduction.md');
    expect(resTask).toContain('sources/paper1.pdf');
  });
});
