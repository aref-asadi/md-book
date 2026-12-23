import React, { useRef } from 'react';
import {
  Bold,
  BookMarked,
  Bookmark,
  Code,
  FileText,
  FileUp,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Lightbulb,
  ListTree,
  Quote,
  SeparatorHorizontal,
  Sigma,
  Sparkles,
  StickyNote,
  Table,
} from 'lucide-react';

interface EditorToolbarProps {
  showOutline: boolean;
  onToggleOutline: () => void;
  onInsertSnippet: (before: string, after?: string, placeholder?: string) => void;
  onImportMarkdown: (content: string, fileName: string) => void;
  onImportDocx: (file: File) => void;
  onQuickUploadImage: (file: File) => void;
}

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  showOutline,
  onToggleOutline,
  onInsertSnippet,
  onImportMarkdown,
  onImportDocx,
  onQuickUploadImage,
}) => {
  const mdInputRef = useRef<HTMLInputElement>(null);
  const docxInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="editor-toolbar">
      <button
        type="button"
        className={`tool-btn ${showOutline ? 'active' : ''}`}
        title="نمایش / مخفی کردن فهرست فصل‌ها و تیترها (Outline)"
        onClick={onToggleOutline}
      >
        <ListTree size={15} />
        <span>فهرست فصل‌ها</span>
      </button>

      <button
        type="button"
        className="tool-btn"
        title="تیتر فصل (H1)"
        onClick={() => onInsertSnippet('\n# ', '\n', 'فصل اول: عنوان فصل')}
      >
        <Heading1 size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="زیرتیتر (H2)"
        onClick={() => onInsertSnippet('\n## ', '\n', 'عنوان بخش')}
      >
        <Heading2 size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="زیربخش (H3)"
        onClick={() => onInsertSnippet('\n### ', '\n', 'زیربخش')}
      >
        <Heading3 size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="ضخیم (Bold)"
        onClick={() => onInsertSnippet('**', '**', 'متن ضخیم')}
      >
        <Bold size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="کج (Italic)"
        onClick={() => onInsertSnippet('*', '*', 'متن کج')}
      >
        <Italic size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="نقل‌قول"
        onClick={() => onInsertSnippet('\n> ', '\n', 'متن نقل‌قول')}
      >
        <Quote size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="بلوک کد"
        onClick={() => onInsertSnippet('\n```ts\n', '\n```\n', '// کد شما')}
      >
        <Code size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="فرمول ریاضی LaTeX"
        onClick={() => onInsertSnippet('\n$$\n', '\n$$\n', 'E = mc^2')}
      >
        <Sigma size={15} />
        <span>فرمول</span>
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج جدول همراه با عنوان و شناسه ارجاع متقابل ([@tbl:t1])"
        onClick={() =>
          onInsertSnippet(
            '\nجدول: عنوان توضیحی جدول {#tbl:t1}\n| ستون ۱ | ستون ۲ |\n|---|---|\n| مقدار ۱ | مقدار ۲ |\n',
            ''
          )
        }
      >
        <Table size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج پانوشت پایین صفحه (پشتیبانی از چند پاراگراف)"
        onClick={() =>
          onInsertSnippet(
            '[^fn1]',
            '\n\n[^fn1]: متن پانوشت پایین صفحه\n    ادامه پاراگراف یا توضیحات تکمیلی'
          )
        }
      >
        <StickyNote size={15} />
        <span>پانوشت</span>
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج استناد علمی/کتابی"
        onClick={() => onInsertSnippet('[@', ']', 'rezai1402')}
      >
        <BookMarked size={15} />
        <span>رفرنس</span>
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج جداکننده بخش کتاب (:::part)"
        onClick={() =>
          onInsertSnippet('\n:::part بخش اول\n', '\n:::\n', 'عنوان بخش اول کتاب')
        }
      >
        <Bookmark size={14} />
        <span>بخش</span>
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج نقل‌قول آغازین فصل (:::epigraph)"
        onClick={() =>
          onInsertSnippet(
            '\n:::epigraph\n',
            '\n— نام گوینده\n:::\n',
            'جمله قصار یا نقل‌قول آغازین فصل...'
          )
        }
      >
        <Sparkles size={14} />
        <span>آغاز فصل</span>
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج باکس خلاصه ایده (:::summary)"
        onClick={() =>
          onInsertSnippet(
            '\n:::summary خلاصه ایده\n',
            '\n:::\n',
            'چکیده کلیدی این فصل برای خواننده...'
          )
        }
      >
        <Lightbulb size={14} />
        <span>خلاصه ایده</span>
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج شکست صفحه (Ctrl+Enter)"
        onClick={() => onInsertSnippet('\n<!-- pagebreak -->\n', '')}
      >
        <SeparatorHorizontal size={15} />
        <span>صفحه جدید</span>
      </button>

      <button
        type="button"
        className="tool-btn"
        title="آپلود و درج تصویر (یا بکشید و رها کنید)"
        onClick={() => imgInputRef.current?.click()}
      >
        <ImagePlus size={15} />
        <span>تصویر</span>
      </button>
      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onQuickUploadImage(file);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        className="tool-btn"
        title="وارد کردن فایل Markdown (.md)"
        onClick={() => mdInputRef.current?.click()}
      >
        <FileUp size={15} />
        <span>ورود MD</span>
      </button>
      <input
        ref={mdInputRef}
        type="file"
        accept=".md,.markdown,.txt"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const text = await file.text();
            onImportMarkdown(text, file.name);
          }
          e.target.value = '';
        }}
      />

      <button
        type="button"
        className="tool-btn"
        title="تبدیل مستقیم متن فایل Word (.docx) به Markdown داخل ویرایشگر"
        onClick={() => docxInputRef.current?.click()}
      >
        <FileText size={15} />
        <span>ورود Word</span>
      </button>
      <input
        ref={docxInputRef}
        type="file"
        accept=".docx"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImportDocx(file);
          e.target.value = '';
        }}
      />
    </div>
  );
};
