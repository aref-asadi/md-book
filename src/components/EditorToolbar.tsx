import React from 'react';
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  ListTree,
  Quote,
  SeparatorHorizontal,
  Sigma,
  StickyNote,
  Table,
} from 'lucide-react';

interface EditorToolbarProps {
  showOutline: boolean;
  onToggleOutline: () => void;
  onInsertSnippet: (before: string, after?: string, placeholder?: string) => void;
  onInsertFootnote: () => void;
}

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  showOutline,
  onToggleOutline,
  onInsertSnippet,
  onInsertFootnote,
}) => {
  const handleInsertBlock = (blockType: string) => {
    if (blockType === 'part') {
      onInsertSnippet('\n:::part بخش اول\n', '\n:::\n', 'عنوان بخش');
    } else if (blockType === 'quote') {
      onInsertSnippet('\n:::quote\n', '\n— نام گوینده\n:::\n', 'متن نقل‌قول برجسته...');
    } else if (blockType === 'callout') {
      onInsertSnippet('\n:::callout نکته کلیدی\n', '\n:::\n', 'توضیح یا چکیده بخش...');
    }
  };

  return (
    <div className="editor-toolbar">
      <button
        type="button"
        className={`tool-btn ${showOutline ? 'active' : ''}`}
        title="نمایش / مخفی کردن فهرست فصل‌ها و تیترها"
        onClick={onToggleOutline}
      >
        <ListTree size={15} />
        <span>فهرست فصل‌ها</span>
      </button>

      <span className="toolbar-divider" />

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
        title="نقل‌قول ساده"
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
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج جدول همراه با عنوان و شناسه ارجاع متقابل ([@tbl:t1])"
        onClick={() =>
          onInsertSnippet(
            '\nجدول: عنوان جدول {#tbl:t1}\n| ستون ۱ | ستون ۲ |\n|---|---|\n| مقدار ۱ | مقدار ۲ |\n',
            ''
          )
        }
      >
        <Table size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        title="درج پانوشت در محل مکان‌نما (تعریف در انتهای سند اضافه می‌شود)"
        onClick={onInsertFootnote}
      >
        <StickyNote size={15} />
        <span>پانوشت</span>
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

      <select
        className="toolbar-block-select"
        value=""
        aria-label="درج بلوک نگارشی"
        onChange={(e) => {
          if (e.target.value) handleInsertBlock(e.target.value);
          e.target.value = '';
        }}
      >
        <option value="">+ بلوک نگارشی</option>
        <option value="part">جداکننده بخش (:::part)</option>
        <option value="quote">نقل‌قول برجسته (:::quote)</option>
        <option value="callout">کادر توضیح / خلاصه (:::callout)</option>
      </select>
    </div>
  );
};
