import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  FileText,
  FolderGit2,
  GraduationCap,
  Image as ImageIcon,
  KeyRound,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BOOK_TRANSLATION_TONES,
  buildBookChapterFileNames,
  buildBookMetaMd,
  buildBookTaskMd,
  buildResearchMetaMd,
  buildResearchTaskMd,
  buildShortAgentPrompt,
  DEFAULT_BOOK_TRANSLATION_TONE,
  deleteFileFromGitHub,
  deleteProjectFromGitHub,
  DOCLING_BATCH_COMMAND,
  fetchGitHubFileText,
  getBookTranslationTone,
  listAllProjectFiles,
  listGitHubWorkspaceProjects,
  loadGitHubConfig,
  loadGitHubWorkspaceProject,
  pad2,
  regenerateProjectTaskMd,
  sanitizeFileName,
  saveGitHubConfig,
  slugifyProjectName,
  uploadFileToGitHub,
  type BookChapterSourceSpec,
  type BookTranslationToneId,
  type GitHubRepoConfig,
  type GitHubWorkspaceProject,
  type LoadedGitHubProject,
  type ProjectFileItem,
  type WorkspaceProjectKind,
} from '../services/githubWorkspace';

interface QueuedChapterFile {
  id: string;
  file: File;
  label: string;
}

interface WorkspaceStudioModalProps {
  open: boolean;
  onClose: () => void;
  onLoadProject: (loaded: LoadedGitHubProject) => Promise<void>;
  onNotify: (msg: string) => void;
}

const FILE_CATEGORY_LABELS: Record<ProjectFileItem['category'], string> = {
  task: 'دستورالعمل',
  glossary: 'واژه‌نامه',
  meta: 'شناسنامه',
  source: 'منبع خام',
  chapter: 'فصل خروجی',
  asset: 'تصویر',
  ref: 'منابع',
};

function isImageFile(name: string): boolean {
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(name);
}

export const WorkspaceStudioModal: React.FC<WorkspaceStudioModalProps> = ({
  open,
  onClose,
  onLoadProject,
  onNotify,
}) => {
  const [tab, setTab] = useState<'projects' | 'create' | 'settings'>('projects');
  const [cfg, setCfg] = useState<GitHubRepoConfig>(() => loadGitHubConfig());
  const [projects, setProjects] = useState<GitHubWorkspaceProject[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [busyActionLabel, setBusyActionLabel] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [projectToneOverrides, setProjectToneOverrides] = useState<
    Record<string, BookTranslationToneId>
  >({});

  // Per-project expandable file manager & backup copy drawer
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [busyFilePath, setBusyFilePath] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{ relPath: string; content: string } | null>(null);

  // Create project wizard state
  const [kind, setKind] = useState<WorkspaceProjectKind>('book');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [author, setAuthor] = useState('');
  const [year, setYear] = useState('۱۴۰۵');
  const [translationTone, setTranslationTone] = useState<BookTranslationToneId>(
    DEFAULT_BOOK_TRANSLATION_TONE
  );
  const [notes, setNotes] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [chapterQueue, setChapterQueue] = useState<QueuedChapterFile[]>([]);
  const [bookAssetFiles, setBookAssetFiles] = useState<File[]>([]);

  // Research-specific (Docling .md proposal + materials, zero manual metadata)
  const [proposalFile, setProposalFile] = useState<File | null>(null);
  const [materialFiles, setMaterialFiles] = useState<File[]>([]);
  const [creatingProgress, setCreatingProgress] = useState<string>('');

  const activeToneProfile = getBookTranslationTone(translationTone);

  const refreshProjects = async (activeCfg = cfg) => {
    setLoadingList(true);
    setErrorMsg('');
    try {
      const list = await listGitHubWorkspaceProjects(activeCfg);
      setProjects(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در اتصال به گیت‌هاب');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (open) {
      const latest = loadGitHubConfig();
      setCfg(latest);
      refreshProjects(latest);
    }
  }, [open]);

  if (!open) return null;

  const copyTextSafely = async (text: string, key: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(successMsg);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setPreviewFile({ relPath: key, content: text });
      onNotify('متن در کادر زیر باز شد تا به راحتی کپی کنید.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    saveGitHubConfig(cfg);
    onNotify('تنظیمات اتصال به گیت‌هاب ذخیره شد.');
    setTab('projects');
    await refreshProjects(cfg);
  };

  const handleLoadFromGitHub = async (proj: GitHubWorkspaceProject) => {
    setBusySlug(proj.slug);
    setBusyActionLabel('در حال دریافت...');
    setErrorMsg('');
    try {
      const loaded = await loadGitHubWorkspaceProject(cfg, proj);
      await onLoadProject(loaded);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در بارگذاری پروژه از گیت‌هاب');
    } finally {
      setBusySlug(null);
      setBusyActionLabel('');
    }
  };

  const handleRegenerateTask = async (
    proj: GitHubWorkspaceProject,
    explicitTone?: BookTranslationToneId
  ) => {
    if (!cfg.token) {
      setErrorMsg('برای به‌روزرسانی TASK.md، ابتدا توکن را در تب «اتصال به گیت‌هاب» ذخیره کنید.');
      setTab('settings');
      return;
    }
    const toneToUse = explicitTone ?? projectToneOverrides[proj.slug];
    setBusySlug(proj.slug);
    setBusyActionLabel('آپدیت TASK...');
    setErrorMsg('');
    try {
      await regenerateProjectTaskMd(cfg, proj, toneToUse);
      const toneNote = toneToUse
        ? ` با لحن «${getBookTranslationTone(toneToUse).shortLabel}»`
        : '';
      onNotify(`فایل TASK.md پروژه «${proj.slug}»${toneNote} مطابق فایل‌های فعلی به‌روزرسانی شد.`);
      await refreshProjects(cfg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در به‌روزرسانی TASK.md');
    } finally {
      setBusySlug(null);
      setBusyActionLabel('');
    }
  };

  const handleDeleteProject = async (proj: GitHubWorkspaceProject) => {
    if (!cfg.token) {
      setErrorMsg('برای حذف پروژه از گیت‌هاب، ابتدا توکن را در تب «اتصال به گیت‌هاب» ذخیره کنید.');
      setTab('settings');
      return;
    }
    const fileCount = proj.allPaths.length || listAllProjectFiles(proj).length;
    const ok = window.confirm(
      `آیا از حذف کامل پروژه «${proj.slug}» و تمام ${fileCount.toLocaleString('fa-IR')} فایل داخل آن از مخزن گیت‌هاب مطمئن هستید؟`
    );
    if (!ok) return;

    setBusySlug(proj.slug);
    setBusyActionLabel('در حال حذف...');
    setErrorMsg('');
    try {
      const removed = await deleteProjectFromGitHub(cfg, proj, (done, total) => {
        setBusyActionLabel(`حذف ${done}/${total}...`);
      });
      if (expandedSlug === proj.slug) {
        setExpandedSlug(null);
        setPreviewFile(null);
      }
      onNotify(`پروژه «${proj.slug}» (${removed.toLocaleString('fa-IR')} فایل) از گیت‌هاب حذف شد.`);
      await refreshProjects(cfg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `خطا در حذف پروژه ${proj.slug}`);
    } finally {
      setBusySlug(null);
      setBusyActionLabel('');
    }
  };

  const handleCopyPrompt = async (projSlug: string) => {
    const promptText = buildShortAgentPrompt(cfg, projSlug);
    await copyTextSafely(
      promptText,
      `prompt:${projSlug}`,
      `پرامپت ایجنت (فورک ← PR) برای «${projSlug}» کپی شد.`
    );
  };

  const handleCopyProjectFile = async (repoPath: string, relPath: string) => {
    setBusyFilePath(repoPath);
    setErrorMsg('');
    try {
      const text = await fetchGitHubFileText(cfg, repoPath);
      await copyTextSafely(text, `file:${repoPath}`, `محتوای «${relPath}» کپی شد.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `خطا در خواندن ${relPath}`);
    } finally {
      setBusyFilePath(null);
    }
  };

  const handlePreviewProjectFile = async (repoPath: string, relPath: string) => {
    setBusyFilePath(repoPath);
    setErrorMsg('');
    try {
      const text = await fetchGitHubFileText(cfg, repoPath);
      setPreviewFile({ relPath, content: text });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `خطا در خواندن ${relPath}`);
    } finally {
      setBusyFilePath(null);
    }
  };

  const handleDeleteProjectFile = async (projSlug: string, item: ProjectFileItem) => {
    if (!cfg.token) {
      setErrorMsg('برای حذف فایل در گیت‌هاب، ابتدا توکن را در تب «اتصال به گیت‌هاب» ذخیره کنید.');
      setTab('settings');
      return;
    }
    const ok = window.confirm(`فایل «${item.relPath}» از مخزن گیت‌هاب حذف شود؟`);
    if (!ok) return;

    setBusyFilePath(item.repoPath);
    setErrorMsg('');
    try {
      await deleteFileFromGitHub(
        cfg,
        item.repoPath,
        `chore(workspace): remove ${item.relPath} from ${projSlug}`
      );
      if (previewFile?.relPath === item.relPath) {
        setPreviewFile(null);
      }
      onNotify(`فایل «${item.relPath}» از گیت‌هاب حذف شد.`);
      await refreshProjects(cfg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `خطا در حذف ${item.relPath}`);
    } finally {
      setBusyFilePath(null);
    }
  };

  const handleQuickAddSourceFiles = async (proj: GitHubWorkspaceProject, files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!cfg.token) {
      setErrorMsg('برای آپلود فایل، ابتدا توکن گیت‌هاب را در تب «اتصال به گیت‌هاب» وارد کنید.');
      setTab('settings');
      return;
    }
    setBusySlug(proj.slug);
    setBusyActionLabel('در حال آپلود...');
    setErrorMsg('');
    try {
      const sorted = Array.from(files).sort((a, b) =>
        a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })
      );
      let nextIdx = proj.sourcePaths.length + 1;
      for (const f of sorted) {
        const isImg = isImageFile(f.name);
        const subFolder = isImg ? 'assets' : 'sources';
        let cleanName: string;
        if (isImg) {
          cleanName = sanitizeFileName(f.name);
        } else if (/\.(md|markdown|txt)$/i.test(f.name)) {
          cleanName = buildBookChapterFileNames(nextIdx++, f.name).sourceFileName;
        } else {
          const san = sanitizeFileName(f.name);
          const stripped = san.replace(/^\d+[-_.\s]+/, '');
          cleanName = `${pad2(nextIdx++)}-${stripped || san}`;
        }
        const repoPath = `workspace/${proj.slug}/${subFolder}/${cleanName}`;
        const buf = await f.arrayBuffer();
        await uploadFileToGitHub(cfg, repoPath, buf, `chore(workspace): add ${cleanName} to ${proj.slug}`);
      }
      onNotify(`${sorted.length} فایل به پروژه «${proj.slug}» در گیت‌هاب اضافه شد.`);
      await refreshProjects(cfg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در آپلود فایل');
    } finally {
      setBusySlug(null);
      setBusyActionLabel('');
    }
  };

  const handleAddBookChapters = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const sorted = Array.from(files).sort((a, b) =>
      a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })
    );
    const items: QueuedChapterFile[] = sorted.map((file, i) => ({
      id: `${Date.now()}-${i}-${file.name}`,
      file,
      label: file.name
        .replace(/\.[^.]+$/, '')
        .replace(/^\d+[-_.\s]+/, '')
        .replace(/[-_]en$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim(),
    }));
    setChapterQueue((prev) => [...prev, ...items]);
  };

  const moveChapter = (idx: number, dir: -1 | 1) => {
    setChapterQueue((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg.token) {
      setErrorMsg('برای ساخت پروژه مستقیم در گیت‌هاب، ابتدا Fine-Grained Token را در تب «اتصال به گیت‌هاب» وارد کنید.');
      setTab('settings');
      return;
    }

    if (kind === 'book' && !title.trim()) {
      setErrorMsg('لطفاً عنوان کتاب را وارد کنید.');
      return;
    }

    if (kind === 'research' && !proposalFile) {
      setErrorMsg('لطفاً فایل Markdown پروپوزال پژوهش (خروجی Docling) را انتخاب کنید.');
      return;
    }

    const fallbackName =
      kind === 'research'
        ? slug.trim() || proposalFile?.name.replace(/\.[^.]+$/, '') || 'research'
        : slug.trim() || title;
    const finalSlug = slugifyProjectName(fallbackName);
    setErrorMsg('');

    try {
      if (kind === 'book') {
        let coverAssetPath: string | undefined;
        if (coverFile) {
          setCreatingProgress('در حال آپلود تصویر جلد...');
          const ext = (coverFile.name.split('.').pop() || 'jpg').toLowerCase();
          coverAssetPath = `assets/cover.${ext}`;
          await uploadFileToGitHub(
            cfg,
            `workspace/${finalSlug}/${coverAssetPath}`,
            await coverFile.arrayBuffer(),
            `feat(workspace): add cover for ${finalSlug}`
          );
        }

        const uploadedAssets: string[] = [];
        for (let i = 0; i < bookAssetFiles.length; i++) {
          const img = bookAssetFiles[i];
          const cleanImg = sanitizeFileName(img.name);
          setCreatingProgress(`در حال آپلود تصویر ${i + 1} از ${bookAssetFiles.length} (${img.name})...`);
          await uploadFileToGitHub(
            cfg,
            `workspace/${finalSlug}/assets/${cleanImg}`,
            await img.arrayBuffer(),
            `feat(workspace): add asset ${cleanImg} for ${finalSlug}`
          );
          uploadedAssets.push(cleanImg);
        }

        const chapterSpecs: BookChapterSourceSpec[] = [];
        for (let idx = 0; idx < chapterQueue.length; idx++) {
          const item = chapterQueue[idx];
          const num = idx + 1;
          const { sourceFileName, targetMdFileName } = buildBookChapterFileNames(
            num,
            item.file.name
          );

          setCreatingProgress(
            `در حال آپلود فصل ${num} از ${chapterQueue.length} (${sourceFileName})...`
          );
          await uploadFileToGitHub(
            cfg,
            `workspace/${finalSlug}/sources/${sourceFileName}`,
            await item.file.arrayBuffer(),
            `feat(workspace): upload source ${sourceFileName} for ${finalSlug}`
          );

          chapterSpecs.push({
            index: num,
            label: item.label.trim() || `بخش ${num}`,
            sourceFileName,
            targetMdFileName,
          });
        }

        setCreatingProgress('در حال ثبت 00-meta.md و TASK.md در گیت‌هاب...');
        const metaMd = buildBookMetaMd({
          title,
          author,
          year,
          coverAssetPath,
          translationTone,
        });
        await uploadFileToGitHub(
          cfg,
          `workspace/${finalSlug}/00-meta.md`,
          metaMd,
          `feat(workspace): initialize 00-meta.md for ${finalSlug}`
        );

        const taskMd = buildBookTaskMd({
          slug: finalSlug,
          title,
          author,
          translationTone,
          chapters: chapterSpecs,
          assetFileNames: uploadedAssets,
          notes,
          repoCfg: cfg,
        });
        await uploadFileToGitHub(
          cfg,
          `workspace/${finalSlug}/TASK.md`,
          taskMd,
          `feat(workspace): add agent TASK.md for ${finalSlug}`
        );
      } else {
        // Proposal-driven Research / Thesis project (Docling .md + materials + images)
        let proposalName: string | undefined;
        if (proposalFile) {
          const ext = proposalFile.name.includes('.')
            ? `.${proposalFile.name.split('.').pop()!.toLowerCase()}`
            : '.md';
          proposalName = `proposal${ext === '.markdown' ? '.md' : ext}`;
          setCreatingProgress(`در حال آپلود فایل پروپوزال (${proposalFile.name})...`);
          await uploadFileToGitHub(
            cfg,
            `workspace/${finalSlug}/sources/${proposalName}`,
            await proposalFile.arrayBuffer(),
            `feat(workspace): upload proposal for ${finalSlug}`
          );
        }

        const uploadedMaterials: string[] = [];
        const uploadedAssets: string[] = [];
        let matIdx = 1;
        for (let idx = 0; idx < materialFiles.length; idx++) {
          const f = materialFiles[idx];
          if (isImageFile(f.name)) {
            const cleanImg = sanitizeFileName(f.name);
            setCreatingProgress(`در حال آپلود تصویر/نمودار ${idx + 1} از ${materialFiles.length} (${f.name})...`);
            await uploadFileToGitHub(
              cfg,
              `workspace/${finalSlug}/assets/${cleanImg}`,
              await f.arrayBuffer(),
              `feat(workspace): upload asset ${cleanImg} for ${finalSlug}`
            );
            uploadedAssets.push(cleanImg);
          } else {
            const san = sanitizeFileName(f.name);
            const stripped = san.replace(/^\d+[-_.\s]+/, '');
            const cleanName = `${pad2(matIdx++)}-${stripped || san}`;
            setCreatingProgress(
              `در حال آپلود متریال/نتایج ${idx + 1} از ${materialFiles.length} (${cleanName})...`
            );
            await uploadFileToGitHub(
              cfg,
              `workspace/${finalSlug}/sources/materials/${cleanName}`,
              await f.arrayBuffer(),
              `feat(workspace): upload material ${cleanName} for ${finalSlug}`
            );
            uploadedMaterials.push(cleanName);
          }
        }

        setCreatingProgress('در حال ثبت 00-meta.md و TASK.md پایان‌نامه در گیت‌هاب...');
        const metaMd = buildResearchMetaMd({ slug: finalSlug });
        await uploadFileToGitHub(
          cfg,
          `workspace/${finalSlug}/00-meta.md`,
          metaMd,
          `feat(workspace): initialize thesis 00-meta.md for ${finalSlug}`
        );

        const taskMd = buildResearchTaskMd({
          slug: finalSlug,
          proposalFileName: proposalName,
          materialFileNames: uploadedMaterials,
          assetFileNames: uploadedAssets,
          notes,
          repoCfg: cfg,
        });
        await uploadFileToGitHub(
          cfg,
          `workspace/${finalSlug}/TASK.md`,
          taskMd,
          `feat(workspace): add proposal-driven thesis TASK.md for ${finalSlug}`
        );
      }

      setCreatingProgress('');
      setTitle('');
      setSlug('');
      setNotes('');
      setCoverFile(null);
      setChapterQueue([]);
      setBookAssetFiles([]);
      setProposalFile(null);
      setMaterialFiles([]);
      onNotify(
        `پروژه «${finalSlug}» در مخزن اصلی ثبت شد! فورک (${cfg.forkOwner}/${cfg.repo}) را Sync کنید و پرامپت ایجنت را کپی نمایید.`
      );
      setTab('projects');
      await refreshProjects(cfg);
    } catch (err) {
      setCreatingProgress('');
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ساخت پروژه در گیت‌هاب');
    }
  };

  return (
    <div className="ws-modal-backdrop" onClick={onClose}>
      <div className="ws-modal" onClick={(e) => e.stopPropagation()} dir="rtl">
        <div className="ws-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderGit2 size={19} color="#2563eb" />
            <strong>مدیریت پروژه‌های گیت‌هاب (workspace)</strong>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="بستن">
            <X size={15} />
          </button>
        </div>

        <div className="ws-modal-tabs">
          <button
            type="button"
            className={`ws-tab ${tab === 'projects' ? 'active' : ''}`}
            onClick={() => setTab('projects')}
          >
            📂 پروژه‌ها ({projects.length.toLocaleString('fa-IR')})
          </button>
          <button
            type="button"
            className={`ws-tab ${tab === 'create' ? 'active' : ''}`}
            onClick={() => setTab('create')}
          >
            <Plus size={14} /> پروژه جدید (کتاب / پایان‌نامه)
          </button>
          <button
            type="button"
            className={`ws-tab ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab('settings')}
          >
            <KeyRound size={14} /> اتصال به گیت‌هاب {cfg.token ? '✓' : '⚠'}
          </button>
        </div>

        {errorMsg && <div className="ws-alert ws-alert-error">{errorMsg}</div>}

        <div className="ws-modal-body">
          {tab === 'projects' && (
            <div>
              <div className="ws-toolbar-row">
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  مخزن اصلی: <code>{cfg.owner}/{cfg.repo}</code> | فورک ایجنت: <code>{cfg.forkOwner}/{cfg.repo}</code>
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={loadingList}
                  onClick={() => refreshProjects(cfg)}
                >
                  <RefreshCw size={13} />
                  <span>{loadingList ? 'در حال بررسی...' : 'بروزرسانی زنده'}</span>
                </button>
              </div>

              {projects.length === 0 && !loadingList ? (
                <div className="ws-empty">
                  هیچ پروژه‌ای در <code>workspace/</code> پیدا نشد. از تب «پروژه جدید» اولین کتاب یا پایان‌نامه خود را بسازید.
                </div>
              ) : (
                <div className="ws-project-list">
                  {projects.map((proj) => {
                    const isBusy = busySlug === proj.slug;
                    const isExpanded = expandedSlug === proj.slug;
                    const allFiles = listAllProjectFiles(proj);
                    const chapterOutputs = proj.outputMdPaths.filter(
                      (p) => !/\/00-meta\.md$/i.test(p)
                    ).length;
                    const isLikelyThesis = proj.sourcePaths.some((p) =>
                      /\/sources\/(?:proposal\.|materials\/)/i.test(p)
                    );

                    return (
                      <div key={proj.slug} className="ws-project-card-wrap">
                        <div className="ws-project-card">
                          <div className="ws-project-info">
                            <div className="ws-project-title">{proj.slug}</div>
                            <div className="ws-project-meta">
                              <span>خروجی: {proj.outputMdPaths.length.toLocaleString('fa-IR')} ({chapterOutputs.toLocaleString('fa-IR')} فصل)</span>
                              <span>•</span>
                              <span>منابع: {proj.sourcePaths.length.toLocaleString('fa-IR')}</span>
                              <span>•</span>
                              <span>تصاویر: {proj.assetPaths.length.toLocaleString('fa-IR')}</span>
                              {proj.hasTaskFile && (
                                <>
                                  <span>•</span>
                                  <span style={{ color: '#0f766e' }}>TASK.md ✓</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="ws-project-actions">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={isBusy || proj.outputMdPaths.length === 0}
                              onClick={() => handleLoadFromGitHub(proj)}
                              title="تجمیع تمام فصل‌های آماده و باز کردن در اپ برای دانلود Word"
                            >
                              {isBusy ? busyActionLabel || 'در حال انجام...' : 'بارگذاری در اپ'}
                            </button>

                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={isBusy}
                              onClick={() => handleCopyPrompt(proj.slug)}
                              title="کپی پرامپت کوتاه برای ایجنت روی ریپوی فورک"
                            >
                              {copiedKey === `prompt:${proj.slug}` ? <Check size={13} /> : <Copy size={13} />}
                              <span>{copiedKey === `prompt:${proj.slug}` ? 'کپی شد' : 'پرامپت ایجنت'}</span>
                            </button>

                            {!isLikelyThesis && (
                              <select
                                className="ws-tone-select-inline"
                                disabled={isBusy}
                                value={projectToneOverrides[proj.slug] ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value as BookTranslationToneId | '';
                                  if (!val) return;
                                  setProjectToneOverrides((prev) => ({
                                    ...prev,
                                    [proj.slug]: val,
                                  }));
                                  handleRegenerateTask(proj, val);
                                }}
                                aria-label="انتخاب لحن ترجمه و آپدیت TASK"
                                title="انتخاب لحن ترجمه برای بازنویسی فوری TASK.md"
                              >
                                <option value="">لحن ترجمه...</option>
                                {BOOK_TRANSLATION_TONES.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.shortLabel}
                                  </option>
                                ))}
                              </select>
                            )}

                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={isBusy}
                              onClick={() => handleRegenerateTask(proj)}
                              title="بازسازی و به‌روزرسانی خودکار TASK.md مطابق آخرین قالب و فایل‌های فعلی sources/"
                            >
                              <RefreshCw size={13} />
                              <span>آپدیت TASK</span>
                            </button>

                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={isBusy}
                              onClick={() => {
                                setExpandedSlug(isExpanded ? null : proj.slug);
                                setPreviewFile(null);
                              }}
                              title="مدیریت، مشاهده، کپی دستی و حذف فایل‌های این پروژه"
                            >
                              {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                              <span>فایل‌ها ({allFiles.length.toLocaleString('fa-IR')})</span>
                            </button>

                            <label className="btn btn-sm" style={{ cursor: 'pointer' }} title="افزودن فایل Markdown یا تصویر جدید به این پروژه">
                              <Upload size={13} />
                              <span>+ فایل</span>
                              <input
                                type="file"
                                multiple
                                accept=".md,.markdown,.txt,.csv,.json,.bib,image/*"
                                style={{ display: 'none' }}
                                onChange={(e) => {
                                  handleQuickAddSourceFiles(proj, e.target.files);
                                  e.target.value = '';
                                }}
                              />
                            </label>

                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={isBusy}
                              onClick={() => handleDeleteProject(proj)}
                              title="حذف کامل کل پروژه و تمام فایل‌های آن از مخزن گیت‌هاب"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="ws-files-drawer">
                            <div className="ws-files-drawer-hint">
                              مدیریت فایل‌های پروژه: می‌توانید محتوای فایل‌های Markdown/متنی را کپی یا مشاهده کنید، یا هر فایل اضافی را مستقیم از گیت‌هاب حذف کنید.
                            </div>
                            {allFiles.length === 0 ? (
                              <div style={{ fontSize: 12, color: '#64748b' }}>
                                هیچ فایلی در این پروژه ثبت نشده است.
                              </div>
                            ) : (
                              <div className="ws-files-list">
                                {allFiles.map((tf) => {
                                  const isFileBusy = busyFilePath === tf.repoPath;
                                  const isFileCopied = copiedKey === `file:${tf.repoPath}`;
                                  return (
                                    <div key={tf.repoPath} className="ws-file-row">
                                      <span className={`ws-file-badge ws-badge-${tf.category}`}>
                                        {FILE_CATEGORY_LABELS[tf.category]}
                                      </span>
                                      <code className="ws-file-path" dir="ltr">
                                        {tf.relPath}
                                      </code>
                                      <div className="ws-file-row-actions">
                                        {tf.isText && (
                                          <>
                                            <button
                                              type="button"
                                              className="btn btn-sm"
                                              disabled={isFileBusy}
                                              onClick={() => handleCopyProjectFile(tf.repoPath, tf.relPath)}
                                              title="کپی محتوای فایل"
                                            >
                                              {isFileCopied ? <Check size={12} /> : <Copy size={12} />}
                                              <span>{isFileCopied ? 'کپی شد' : isFileBusy ? '...' : 'کپی'}</span>
                                            </button>
                                            <button
                                              type="button"
                                              className="btn btn-sm"
                                              disabled={isFileBusy}
                                              onClick={() => handlePreviewProjectFile(tf.repoPath, tf.relPath)}
                                              title="مشاهده متن فایل"
                                            >
                                              <Eye size={12} />
                                              <span>مشاهده</span>
                                            </button>
                                          </>
                                        )}
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger"
                                          disabled={isFileBusy}
                                          onClick={() => handleDeleteProjectFile(proj.slug, tf)}
                                          title="حذف این فایل از مخزن گیت‌هاب"
                                        >
                                          <Trash2 size={12} />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {previewFile && (
                              <div className="ws-file-preview">
                                <div className="ws-file-preview-header">
                                  <code dir="ltr">{previewFile.relPath}</code>
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-primary"
                                      onClick={() =>
                                        copyTextSafely(
                                          previewFile.content,
                                          `preview:${previewFile.relPath}`,
                                          `محتوای «${previewFile.relPath}» کپی شد.`
                                        )
                                      }
                                    >
                                      <Copy size={12} />
                                      <span>کپی متن</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() => setPreviewFile(null)}
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                </div>
                                <textarea
                                  readOnly
                                  dir="auto"
                                  rows={10}
                                  value={previewFile.content}
                                  onFocus={(e) => e.currentTarget.select()}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'create' && (
            <form onSubmit={handleCreateProject} className="ws-form">
              <div className="ws-kind-toggle">
                <button
                  type="button"
                  className={`ws-kind-btn ${kind === 'book' ? 'active' : ''}`}
                  onClick={() => setKind('book')}
                >
                  <BookOpen size={16} />
                  <span>ترجمه کتاب (قالب پاب‌لب)</span>
                </button>
                <button
                  type="button"
                  className={`ws-kind-btn ${kind === 'research' ? 'active' : ''}`}
                  onClick={() => setKind('research')}
                >
                  <GraduationCap size={16} />
                  <span>گزارش پایان‌نامه (پروپوزال + متریال)</span>
                </button>
              </div>

              <div className="ws-docling-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#334155' }}>
                  <Terminal size={14} color="#2563eb" />
                  <span>تبدیل یکجای همه فایل‌های پوشه با Docling (خروجی `.md` هم‌نام در همان پوشه):</span>
                </div>
                <div className="ws-docling-cmd-row">
                  <code dir="ltr">{DOCLING_BATCH_COMMAND}</code>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      copyTextSafely(
                        DOCLING_BATCH_COMMAND,
                        'docling-cmd',
                        'دستور تبدیل دسته‌ای Docling کپی شد.'
                      )
                    }
                  >
                    {copiedKey === 'docling-cmd' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'docling-cmd' ? 'کپی شد' : 'کپی دستور'}</span>
                  </button>
                </div>
              </div>

              {kind === 'book' ? (
                <>
                  <div className="ws-grid-2">
                    <label className="ws-field">
                      <span>عنوان کتاب *</span>
                      <input
                        type="text"
                        required
                        placeholder="مثلاً: پول بیشتر از خدا"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </label>

                    <label className="ws-field">
                      <span>نام انگلیسی پوشه (slug)</span>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="more-money-than-god"
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                      />
                    </label>

                    <label className="ws-field">
                      <span>نویسنده کتاب</span>
                      <input
                        type="text"
                        placeholder="سباستین ملابی"
                        value={author}
                        onChange={(e) => setAuthor(e.target.value)}
                      />
                    </label>

                    <label className="ws-field">
                      <span>سال انتشار</span>
                      <input type="text" value={year} onChange={(e) => setYear(e.target.value)} />
                    </label>
                  </div>

                  <label className="ws-field">
                    <span>حیطه و لحن ترجمه (شخصی‌سازی پرامپت `TASK.md`)</span>
                    <select
                      className="ws-tone-select"
                      value={translationTone}
                      onChange={(e) =>
                        setTranslationTone(e.target.value as BookTranslationToneId)
                      }
                    >
                      {BOOK_TRANSLATION_TONES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <span style={{ fontSize: 11.5, color: '#64748b' }}>
                      مناسب برای: {activeToneProfile.domains} — به همراه قوانین ثابت ترجمه کامل و بدون حذفیات، نثر انسانی روان و واژه‌نامه یکپارچه (`glossary.md`).
                    </span>
                  </label>

                  <div className="ws-upload-box">
                    <div className="ws-upload-header">
                      <strong>۱. تصویر جلد کتاب (اختیاری)</strong>
                      <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />
                        <span>{coverFile ? coverFile.name : 'انتخاب تصویر جلد'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="ws-upload-box">
                    <div className="ws-upload-header">
                      <strong>۲. فایل‌های فصل‌های کتاب (فقط Markdown — خروجی Docling)</strong>
                      <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />
                        <span>انتخاب فایل‌های فصل (.md / .txt)</span>
                        <input
                          type="file"
                          multiple
                          accept=".md,.markdown,.txt"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            handleAddBookChapters(e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    <p style={{ fontSize: 11.5, color: '#64748b', margin: '4px 0 8px' }}>
                      منابع با پسوند <code>-en.md</code> در <code>sources/</code> ذخیره می‌شوند (مثل <code>01-single-chapter-en.md</code>) و خروجی ترجمه بدون <code>-en</code> در <code>chapters/</code> (مثل <code>01-single-chapter.md</code>) قرار می‌گیرد.
                    </p>

                    {chapterQueue.length > 0 && (
                      <div className="ws-chapter-queue">
                        {chapterQueue.map((ch, idx) => {
                          const previewNames = buildBookChapterFileNames(idx + 1, ch.file.name);
                          return (
                            <div key={ch.id} className="ws-chapter-row">
                              <span className="ws-chapter-num">{pad2(idx + 1)}</span>
                              <input
                                type="text"
                                className="ws-chapter-label-input"
                                value={ch.label}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setChapterQueue((prev) =>
                                    prev.map((item) =>
                                      item.id === ch.id ? { ...item, label: val } : item
                                    )
                                  );
                                }}
                                placeholder="عنوان فصل (مثلاً: فصل اول)"
                              />
                              <span
                                className="ws-chapter-filename"
                                dir="ltr"
                                title={`منبع: sources/${previewNames.sourceFileName} ← خروجی: chapters/${previewNames.targetMdFileName}`}
                              >
                                {previewNames.sourceFileName}
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={idx === 0}
                                onClick={() => moveChapter(idx, -1)}
                                title="بالا"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={idx === chapterQueue.length - 1}
                                onClick={() => moveChapter(idx, 1)}
                                title="پایین"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() =>
                                  setChapterQueue((prev) => prev.filter((item) => item.id !== ch.id))
                                }
                                title="حذف"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="ws-upload-box">
                    <div className="ws-upload-header">
                      <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <ImageIcon size={15} color="#2563eb" />
                        <span>۳. تصاویر و نمودارهای استخراج‌شده توسط Docling (اختیاری)</span>
                      </strong>
                      <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />
                        <span>انتخاب تصاویر ({bookAssetFiles.length.toLocaleString('fa-IR')})</span>
                        <input
                          type="file"
                          multiple
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            if (e.target.files) {
                              setBookAssetFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {bookAssetFiles.length > 0 && (
                      <div className="ws-chapter-queue">
                        {bookAssetFiles.map((f, idx) => (
                          <div key={`${f.name}-${idx}`} className="ws-chapter-row">
                            <span className="ws-chapter-num">IMG</span>
                            <span className="ws-chapter-filename" dir="ltr" style={{ flex: 1 }}>
                              {f.name}
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() =>
                                setBookAssetFiles((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="ws-alert ws-alert-info" style={{ margin: 0 }}>
                    فایل پروپوزال و متریال‌ها را پس از تبدیل با <strong>Docling</strong> به فرمت <code>.md</code> آپلود کنید.
                    تصاویر و نمودارها به‌صورت خودکار در <code>assets/</code> و فایل‌های متنی/داده در <code>sources/materials/</code> ذخیره می‌شوند تا ایجنت فصول ۱ تا ۵ و <code>references.json</code> را یکپارچه تولید کند.
                  </div>

                  <label className="ws-field">
                    <span>نام پوشه پروژه در workspace (انگلیسی کوتاه — اختیاری)</span>
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="مثلاً: berberis-synergy-thesis"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                    />
                  </label>

                  <div className="ws-upload-box">
                    <div className="ws-upload-header">
                      <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FileText size={15} color="#2563eb" />
                        <span>۱. فایل Markdown پروپوزال پژوهش (خروجی Docling) *</span>
                      </strong>
                      <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />
                        <span>{proposalFile ? proposalFile.name : 'انتخاب پروپوزال (.md / .txt)'}</span>
                        <input
                          type="file"
                          accept=".md,.markdown,.txt"
                          style={{ display: 'none' }}
                          onChange={(e) => setProposalFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="ws-upload-box">
                    <div className="ws-upload-header">
                      <strong>۲. متریال‌ها (.md / .csv / .txt) و تصاویر/نمودارهای نتایج</strong>
                      <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />
                        <span>انتخاب فایل‌ها (چندتایی)</span>
                        <input
                          type="file"
                          multiple
                          accept=".md,.markdown,.txt,.csv,.tsv,.json,image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            if (e.target.files) {
                              setMaterialFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {materialFiles.length > 0 && (
                      <div className="ws-chapter-queue">
                        {materialFiles.map((f, idx) => (
                          <div key={`${f.name}-${idx}`} className="ws-chapter-row">
                            <span className="ws-chapter-num">
                              {isImageFile(f.name) ? 'IMG' : pad2(idx + 1)}
                            </span>
                            <span className="ws-chapter-filename" dir="ltr" style={{ flex: 1 }}>
                              {f.name}
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() =>
                                setMaterialFiles((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              <label className="ws-field">
                <span>یادداشت کوتاه برای ایجنت (اختیاری)</span>
                <textarea
                  rows={2}
                  placeholder={
                    kind === 'book'
                      ? 'مثلاً: لحن طنزآمیز نویسنده حفظ شود و اصطلاحات تاریخی توضیح کوتاه داشته باشند...'
                      : 'مثلاً: تمرکز ویژه روی مقایسه نتایج جدول ۲ با مقالات ۲۰۲۴ تا ۲۰۲۶...'
                  }
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              {creatingProgress && (
                <div className="ws-alert ws-alert-info">{creatingProgress}</div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={Boolean(creatingProgress)}
                >
                  <Upload size={15} />
                  <span>
                    {creatingProgress ? 'در حال ثبت در گیت‌هاب...' : 'ساخت پروژه و آپلود در گیت‌هاب'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="ws-form">
              <div className="ws-alert ws-alert-info">
                اپ فایل‌های جدید را روی <strong>مخزن اصلی</strong> ثبت می‌کند و خروجی نهایی را زنده از همانجا می‌خواند.
                ایجنت روی <strong>ریپوی فورک‌شده</strong> کار می‌کند و در نهایت Pull Request به مخزن اصلی می‌زند تا قبل از مرج، محدوده تغییرات را بررسی کنید.
                توکن Fine-Grained (با دسترسی <code>Contents: Read and write</code> فقط برای همین ریپو) تنها در مرورگر خودتان ذخیره می‌شود.
              </div>

              <div className="ws-grid-2">
                <label className="ws-field">
                  <span>مالک مخزن اصلی (Upstream Owner)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={cfg.owner}
                    onChange={(e) => setCfg((c) => ({ ...c, owner: e.target.value }))}
                  />
                </label>
                <label className="ws-field">
                  <span>مالک ریپوی فورک‌شده (Fork Owner برای ایجنت)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={cfg.forkOwner}
                    onChange={(e) => setCfg((c) => ({ ...c, forkOwner: e.target.value }))}
                  />
                </label>
                <label className="ws-field">
                  <span>نام مخزن (Repo)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={cfg.repo}
                    onChange={(e) => setCfg((c) => ({ ...c, repo: e.target.value }))}
                  />
                </label>
                <label className="ws-field">
                  <span>شاخه (Branch)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={cfg.branch}
                    onChange={(e) => setCfg((c) => ({ ...c, branch: e.target.value }))}
                  />
                </label>
              </div>

              <label className="ws-field">
                <span>GitHub Fine-Grained Token</span>
                <input
                  type="password"
                  dir="ltr"
                  placeholder="github_pat_..."
                  value={cfg.token}
                  onChange={(e) => setCfg((c) => ({ ...c, token: e.target.value }))}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="submit" className="btn btn-primary">
                  ذخیره و بررسی اتصال
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
