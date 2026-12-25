import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  FolderGit2,
  GraduationCap,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildBookMetaMd,
  buildBookTaskMd,
  buildResearchMetaMd,
  buildResearchTaskMd,
  buildShortAgentPrompt,
  listGitHubWorkspaceProjects,
  loadGitHubConfig,
  loadGitHubWorkspaceProject,
  pad2,
  sanitizeFileName,
  saveGitHubConfig,
  slugifyProjectName,
  uploadFileToGitHub,
  type BookChapterSourceSpec,
  type GitHubRepoConfig,
  type GitHubWorkspaceProject,
  type LoadedGitHubProject,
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
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Create project wizard state
  const [kind, setKind] = useState<WorkspaceProjectKind>('book');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [author, setAuthor] = useState('');
  const [year, setYear] = useState('۱۴۰۵');
  const [notesOrBrief, setNotesOrBrief] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [chapterQueue, setChapterQueue] = useState<QueuedChapterFile[]>([]);
  // Research-specific fields
  const [university, setUniversity] = useState('دانشگاه علوم پزشکی البرز');
  const [faculty, setFaculty] = useState('دانشکده داروسازی');
  const [supervisor, setSupervisor] = useState('');
  const [researchFiles, setResearchFiles] = useState<File[]>([]);
  const [creatingProgress, setCreatingProgress] = useState<string>('');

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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    saveGitHubConfig(cfg);
    onNotify('تنظیمات اتصال به گیت‌هاب ذخیره شد.');
    setTab('projects');
    await refreshProjects(cfg);
  };

  const handleLoadFromGitHub = async (proj: GitHubWorkspaceProject) => {
    setBusySlug(proj.slug);
    setErrorMsg('');
    try {
      const loaded = await loadGitHubWorkspaceProject(cfg, proj);
      await onLoadProject(loaded);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در بارگذاری پروژه از گیت‌هاب');
    } finally {
      setBusySlug(null);
    }
  };

  const handleCopyPrompt = async (projSlug: string) => {
    const promptText = buildShortAgentPrompt(cfg, projSlug);
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedSlug(projSlug);
      onNotify(`پرامپت ایجنت برای «${projSlug}» کپی شد.`);
      setTimeout(() => setCopiedSlug(null), 2000);
    } catch {
      window.prompt('پرامپت ایجنت را کپی کنید:', promptText);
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
    setErrorMsg('');
    try {
      const sorted = Array.from(files).sort((a, b) =>
        a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })
      );
      let nextIdx = proj.sourcePaths.length + 1;
      for (const f of sorted) {
        const isImage = /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name);
        const subFolder = isImage ? 'assets' : 'sources';
        const cleanName = isImage
          ? sanitizeFileName(f.name)
          : `${pad2(nextIdx++)}-${sanitizeFileName(f.name)}`;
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
      label: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim(),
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
    if (!title.trim()) {
      setErrorMsg('لطفاً عنوان پروژه را وارد کنید.');
      return;
    }

    const finalSlug = slugifyProjectName(slug.trim() || title);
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

        const chapterSpecs: BookChapterSourceSpec[] = [];
        for (let idx = 0; idx < chapterQueue.length; idx++) {
          const item = chapterQueue[idx];
          const num = idx + 1;
          const cleanSource = `${pad2(num)}-${sanitizeFileName(item.file.name)}`;
          const baseNoExt = sanitizeFileName(item.file.name).replace(/\.[^.]+$/, '');
          const targetMd = `${pad2(num)}-${baseNoExt || `ch${pad2(num)}`}.md`;

          setCreatingProgress(`در حال آپلود فصل ${num} از ${chapterQueue.length} (${item.file.name})...`);
          await uploadFileToGitHub(
            cfg,
            `workspace/${finalSlug}/sources/${cleanSource}`,
            await item.file.arrayBuffer(),
            `feat(workspace): upload source ${cleanSource} for ${finalSlug}`
          );

          chapterSpecs.push({
            index: num,
            label: item.label.trim() || `بخش ${num}`,
            sourceFileName: cleanSource,
            targetMdFileName: targetMd,
          });
        }

        setCreatingProgress('در حال ثبت 00-meta.md و TASK.md در گیت‌هاب...');
        const metaMd = buildBookMetaMd({
          title,
          author,
          year,
          coverAssetPath,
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
          chapters: chapterSpecs,
          notes: notesOrBrief,
        });
        await uploadFileToGitHub(
          cfg,
          `workspace/${finalSlug}/TASK.md`,
          taskMd,
          `feat(workspace): add agent TASK.md for ${finalSlug}`
        );
      } else {
        const uploadedNames: string[] = [];
        for (let idx = 0; idx < researchFiles.length; idx++) {
          const f = researchFiles[idx];
          const cleanName = `${pad2(idx + 1)}-${sanitizeFileName(f.name)}`;
          setCreatingProgress(`در حال آپلود متریال ${idx + 1} از ${researchFiles.length} (${f.name})...`);
          await uploadFileToGitHub(
            cfg,
            `workspace/${finalSlug}/sources/${cleanName}`,
            await f.arrayBuffer(),
            `feat(workspace): upload research material ${cleanName} for ${finalSlug}`
          );
          uploadedNames.push(cleanName);
        }

        setCreatingProgress('در حال ساخت ساختار گزارش پایان‌نامه (00-meta.md و TASK.md)...');
        const metaMd = buildResearchMetaMd({
          title,
          author,
          university,
          faculty,
          supervisor,
          year,
        });
        await uploadFileToGitHub(
          cfg,
          `workspace/${finalSlug}/00-meta.md`,
          metaMd,
          `feat(workspace): initialize research 00-meta.md for ${finalSlug}`
        );

        const taskMd = buildResearchTaskMd({
          slug: finalSlug,
          title,
          researchBrief: notesOrBrief,
          sourceFileNames: uploadedNames,
        });
        await uploadFileToGitHub(
          cfg,
          `workspace/${finalSlug}/TASK.md`,
          taskMd,
          `feat(workspace): add research TASK.md for ${finalSlug}`
        );
      }

      setCreatingProgress('');
      setTitle('');
      setSlug('');
      setNotesOrBrief('');
      setCoverFile(null);
      setChapterQueue([]);
      setResearchFiles([]);
      onNotify(`پروژه «${finalSlug}» در گیت‌هاب ساخته شد! حالا پرامپت ایجنت را کپی کنید.`);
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
            <Plus size={14} /> پروژه جدید (کتاب / تحقیق)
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
                  مخزن متصل: <code>{cfg.owner}/{cfg.repo}</code> ({cfg.branch}) — خواندن زنده بدون نیاز به دیپلوی مجدد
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
                  هیچ پروژه‌ای در <code>workspace/</code> پیدا نشد. از تب «پروژه جدید» اولین کتاب یا تحقیق خود را بسازید.
                </div>
              ) : (
                <div className="ws-project-list">
                  {projects.map((proj) => {
                    const isBusy = busySlug === proj.slug;
                    const chapterOutputs = proj.outputMdPaths.filter(
                      (p) => !/\/00-meta\.md$/i.test(p)
                    ).length;
                    return (
                      <div key={proj.slug} className="ws-project-card">
                        <div className="ws-project-info">
                          <div className="ws-project-title">{proj.slug}</div>
                          <div className="ws-project-meta">
                            <span>فایل‌های خروجی: {proj.outputMdPaths.length.toLocaleString('fa-IR')} ({chapterOutputs.toLocaleString('fa-IR')} فصل)</span>
                            <span>•</span>
                            <span>منابع آپلودشده: {proj.sourcePaths.length.toLocaleString('fa-IR')}</span>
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
                            {isBusy ? 'در حال دریافت...' : 'بارگذاری در اپ'}
                          </button>

                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handleCopyPrompt(proj.slug)}
                            title="کپی پرامپت کوتاه برای ایجنت"
                          >
                            {copiedSlug === proj.slug ? <Check size={13} /> : <Copy size={13} />}
                            <span>{copiedSlug === proj.slug ? 'کپی شد' : 'پرامپت ایجنت'}</span>
                          </button>

                          <label className="btn btn-sm" style={{ cursor: 'pointer' }} title="افزودن فایل فصل یا تصویر جدید به این پروژه">
                            <Upload size={13} />
                            <span>+ فایل</span>
                            <input
                              type="file"
                              multiple
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                handleQuickAddSourceFiles(proj, e.target.files);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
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
                  <span>پروژه پژوهشی / پایان‌نامه (البرز)</span>
                </button>
              </div>

              <div className="ws-grid-2">
                <label className="ws-field">
                  <span>عنوان پروژه *</span>
                  <input
                    type="text"
                    required
                    placeholder={kind === 'book' ? 'مثلاً: پول بیشتر از خدا' : 'مثلاً: بررسی اثر هم‌افزایی...'}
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
                  <span>{kind === 'book' ? 'نویسنده کتاب' : 'نام پژوهشگر / دانشجو'}</span>
                  <input
                    type="text"
                    placeholder={kind === 'book' ? 'سباستین ملابی' : 'عارف اسدی'}
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                  />
                </label>

                <label className="ws-field">
                  <span>سال / تاریخ</span>
                  <input type="text" value={year} onChange={(e) => setYear(e.target.value)} />
                </label>
              </div>

              {kind === 'research' && (
                <div className="ws-grid-2">
                  <label className="ws-field">
                    <span>دانشگاه / مرکز</span>
                    <input
                      type="text"
                      value={university}
                      onChange={(e) => setUniversity(e.target.value)}
                    />
                  </label>
                  <label className="ws-field">
                    <span>دانشکده / گروه</span>
                    <input
                      type="text"
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                    />
                  </label>
                  <label className="ws-field">
                    <span>استاد راهنما / ناظر</span>
                    <input
                      type="text"
                      value={supervisor}
                      onChange={(e) => setSupervisor(e.target.value)}
                    />
                  </label>
                </div>
              )}

              <label className="ws-field">
                <span>
                  {kind === 'book'
                    ? 'یادداشت کوتاه برای ایجنت (اختیاری — مثلاً لحن ترجمه یا نکات خاص)'
                    : 'موضوع، هدف و سؤالات تحقیق برای Deep Research'}
                </span>
                <textarea
                  rows={3}
                  placeholder={
                    kind === 'book'
                      ? 'مثلاً: پاورقی‌های نسخه اصلی را حفظ کن و اصطلاحات مالی را در اولین کاربرد انگلیسی هم بیاور...'
                      : 'مسئله پژوهش، بازه زمانی مقالات مورد نظر و محورهای اصلی گزارش را بنویسید...'
                  }
                  value={notesOrBrief}
                  onChange={(e) => setNotesOrBrief(e.target.value)}
                />
              </label>

              {kind === 'book' ? (
                <>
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
                      <strong>۲. فایل‌های فصل‌های کتاب (تکه‌تکه‌شده توسط شما)</strong>
                      <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />
                        <span>انتخاب چند فایل (PDF / TXT / DOCX)</span>
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.txt,.md,.docx,.epub"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            handleAddBookChapters(e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    <p style={{ fontSize: 11.5, color: '#64748b', margin: '4px 0 8px' }}>
                      فایل‌ها به‌صورت خودکار شماره‌گذاری (`01-`, `02-`, ...) و در <code>sources/</code> ذخیره می‌شوند. می‌توانید ترتیب و عنوان هر فصل را همینجا تنظیم کنید:
                    </p>

                    {chapterQueue.length > 0 && (
                      <div className="ws-chapter-queue">
                        {chapterQueue.map((ch, idx) => (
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
                            <span className="ws-chapter-filename" dir="ltr">
                              {ch.file.name}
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
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="ws-upload-box">
                  <div className="ws-upload-header">
                    <strong>متریال و مقالات مرجع پروژه (اختیاری)</strong>
                    <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                      <Upload size={13} />
                      <span>آپلود متریال (PDF / DOCX / TXT / CSV)</span>
                      <input
                        type="file"
                        multiple
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          if (e.target.files) {
                            setResearchFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <p style={{ fontSize: 11.5, color: '#64748b', margin: '4px 0 8px' }}>
                    ساختار ثابت ۵ فصل پایان‌نامه (کلیات، مرور متون، مواد و روش‌ها، یافته‌ها، بحث و نتیجه‌گیری) به‌صورت خودکار در <code>TASK.md</code> ساخته می‌شود.
                  </p>
                  {researchFiles.length > 0 && (
                    <div className="ws-chapter-queue">
                      {researchFiles.map((f, idx) => (
                        <div key={`${f.name}-${idx}`} className="ws-chapter-row">
                          <span className="ws-chapter-num">{pad2(idx + 1)}</span>
                          <span className="ws-chapter-filename" dir="ltr" style={{ flex: 1 }}>
                            {f.name}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() =>
                              setResearchFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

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
                برای آپلود مستقیم پروژه‌ها از گوشی و لپ‌تاپ روی ریپو، یک{' '}
                <strong>Fine-Grained Personal Access Token</strong> در گیت‌هاب فقط برای همین ریپو با دسترسی{' '}
                <code>Contents: Read and write</code> بسازید و اینجا وارد کنید. توکن فقط در مرورگر خودتان ذخیره می‌شود.
              </div>

              <div className="ws-grid-2">
                <label className="ws-field">
                  <span>مالک مخزن (Owner)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={cfg.owner}
                    onChange={(e) => setCfg((c) => ({ ...c, owner: e.target.value }))}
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
                <label className="ws-field">
                  <span>GitHub Token (Fine-Grained)</span>
                  <input
                    type="password"
                    dir="ltr"
                    placeholder="github_pat_..."
                    value={cfg.token}
                    onChange={(e) => setCfg((c) => ({ ...c, token: e.target.value }))}
                  />
                </label>
              </div>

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
