import { describe, expect, it } from 'vitest';
import { listWorkspaceDocuments, loadWorkspaceDocument } from '../workspaceLoader';

describe('workspaceLoader', () => {
  it('discovers markdown projects in /workspace while excluding README, NOTES, and PROMPT files', () => {
    const docs = listWorkspaceDocuments();
    const ids = docs.map((d) => d.id);

    expect(ids).toContain('sample-publab');
    expect(docs.some((d) => d.mdPaths.some((p) => /readme|prompt|notes/i.test(p)))).toBe(false);
  });

  it('loads and merges markdown content for a workspace project', async () => {
    const docs = listWorkspaceDocuments();
    const sample = docs.find((d) => d.id === 'sample-publab');
    expect(sample).toBeDefined();
    expect(sample!.fileCount).toBeGreaterThanOrEqual(1);

    const loaded = await loadWorkspaceDocument(sample!);
    expect(loaded.markdown).toContain('preset: book-startuplab-editorial');
    expect(loaded.markdown).toContain('نمونه خروجی ایجنت');
  });
});
