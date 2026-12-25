import { describe, expect, it } from 'vitest';
import { listWorkspaceDocuments, loadWorkspaceDocument } from '../workspaceLoader';

describe('workspaceLoader', () => {
  it('discovers markdown documents in /workspace while excluding README and PROMPT files', () => {
    const docs = listWorkspaceDocuments();
    const ids = docs.map((d) => d.id);

    expect(ids).toContain('sample-publab');
    expect(docs.some((d) => /readme|prompt/i.test(d.mdPath))).toBe(false);
  });

  it('loads markdown content for a workspace document', async () => {
    const docs = listWorkspaceDocuments();
    const sample = docs.find((d) => d.id === 'sample-publab');
    expect(sample).toBeDefined();

    const loaded = await loadWorkspaceDocument(sample!);
    expect(loaded.markdown).toContain('preset: book-startuplab-editorial');
    expect(loaded.markdown).toContain('نمونه خروجی ایجنت');
  });
});
