import { describe, expect, it } from 'vitest';
import {
  buildBookMetaMd,
  buildBookTaskMd,
  buildResearchMetaMd,
  buildResearchTaskMd,
  buildShortAgentPrompt,
  DEFAULT_GITHUB_CONFIG,
  DOCLING_BATCH_COMMAND,
  groupTreeEntriesIntoProjects,
  listAllProjectFiles,
  listProjectTextFiles,
  slugifyProjectName,
} from '../githubWorkspace';

describe('githubWorkspace service', () => {
  it('groups GitHub tree paths into projects, lists all files (including binary PDFs/images for deletion), and filters text files for copy', () => {
    const paths = [
      'workspace/README.md',
      'workspace/alpha-book/TASK.md',
      'workspace/alpha-book/00-meta.md',
      'workspace/alpha-book/chapters/10-ch10.md',
      'workspace/alpha-book/chapters/02-ch02.md',
      'workspace/alpha-book/chapters/01-intro.md',
      'workspace/alpha-book/sources/01-intro.md',
      'workspace/alpha-book/sources/02-ch02.md',
      'workspace/alpha-book/sources/raw-scan.pdf',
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

    const allBookFiles = listAllProjectFiles(book);
    expect(allBookFiles.some((f) => f.relPath === 'sources/raw-scan.pdf' && !f.isText)).toBe(true);
    expect(allBookFiles.some((f) => f.relPath === 'assets/cover.jpg' && f.category === 'asset')).toBe(true);

    const bookTextFiles = listProjectTextFiles(book);
    expect(bookTextFiles.map((f) => f.relPath)).toEqual([
      'TASK.md',
      '00-meta.md',
      'chapters/01-intro.md',
      'chapters/02-ch02.md',
      'chapters/10-ch10.md',
      'sources/01-intro.md',
      'sources/02-ch02.md',
    ]);
    expect(bookTextFiles.some((f) => f.relPath.endsWith('.pdf'))).toBe(false);

    const thesis = projects.find((p) => p.slug === 'bio-thesis')!;
    expect(thesis.refPath).toBe('workspace/bio-thesis/references.json');
    expect(listProjectTextFiles(thesis).some((f) => f.category === 'ref')).toBe(true);
  });

  it('builds Docling-ready Book & Proposal-driven Research TASK.md with live-sources rule and batch command', () => {
    expect(DOCLING_BATCH_COMMAND).toContain('docling .');
    expect(DOCLING_BATCH_COMMAND).toContain('--output .');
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
          sourceFileName: '01-intro.md',
          targetMdFileName: '01-intro.md',
        },
      ],
      assetFileNames: ['fig1.png'],
      repoCfg: DEFAULT_GITHUB_CONFIG,
    });
    expect(bookTask).toContain('Docling');
    expect(bookTask).toContain('ملاک نهایی');
    expect(bookTask).toContain('sources/01-intro.md');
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

    const prompt = buildShortAgentPrompt(DEFAULT_GITHUB_CONFIG, 'my-thesis');
    expect(prompt).toContain('contrarianist/md-book');
    expect(prompt).toContain('aref-asadi/md-book');
  });
});
