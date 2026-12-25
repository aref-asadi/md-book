import { describe, expect, it } from 'vitest';
import {
  buildBookMetaMd,
  buildBookTaskMd,
  buildResearchMetaMd,
  buildResearchTaskMd,
  buildShortAgentPrompt,
  DEFAULT_GITHUB_CONFIG,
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

  it('builds goal-oriented Book & Proposal-driven Research TASK.md and fork-to-upstream agent prompt', () => {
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
      repoCfg: DEFAULT_GITHUB_CONFIG,
    });
    expect(bookTask).toContain('sources/01-intro.pdf');
    expect(bookTask).toContain('chapters/01-intro.md');
    expect(bookTask).toContain('contrarianist/md-book');
    expect(bookTask).toContain('aref-asadi/md-book');

    const resMeta = buildResearchMetaMd({ slug: 'my-thesis' });
    expect(resMeta).toContain('preset: academic-alborz-thesis');

    const resTask = buildResearchTaskMd({
      slug: 'my-thesis',
      proposalFileName: 'proposal.pdf',
      materialFileNames: ['01-spss-output.xlsx', '02-lab-results.pdf'],
      repoCfg: DEFAULT_GITHUB_CONFIG,
    });
    expect(resTask).toContain('sources/proposal.pdf');
    expect(resTask).toContain('sources/materials/01-spss-output.xlsx');
    expect(resTask).toContain('references.json');
    expect(resTask).toContain('فصل اول');
    expect(resTask).toContain('فصل پنجم');
    expect(resTask).toContain('فقط `workspace/my-thesis/`');

    const prompt = buildShortAgentPrompt(DEFAULT_GITHUB_CONFIG, 'my-thesis');
    expect(prompt).toContain('contrarianist/md-book');
    expect(prompt).toContain('aref-asadi/md-book');
    expect(prompt).toContain('workspace/my-thesis/TASK.md');
  });
});
