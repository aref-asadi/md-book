import React, { useMemo, useState } from 'react';
import { ListTree, Search, X } from 'lucide-react';

export interface OutlineItem {
  id: string;
  level: 0 | 1 | 2 | 3 | 4;
  text: string;
  lineNumber: number;
  /** Index among standard h1..h4 headings in preview DOM (-1 for :::part blocks) */
  previewHeadingIndex: number;
}

interface DocumentOutlineProps {
  markdown: string;
  onJumpToItem: (item: OutlineItem) => void;
  onClose: () => void;
}

export function extractOutlineItems(markdown: string): OutlineItem[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const items: OutlineItem[] = [];
  let inFence = false;
  let inFrontmatter = false;
  let previewHeadingIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (i === 0 && line.trim() === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (line.trim() === '---') inFrontmatter = false;
      continue;
    }

    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    // Detect `:::part ...` editorial divider blocks
    const partMatch = line.match(/^:::part(?:\s+(.+))?$/);
    if (partMatch) {
      const nextLine = (lines[i + 1] || '').trim();
      const label = [partMatch[1]?.trim(), nextLine && nextLine !== ':::' ? nextLine : '']
        .filter(Boolean)
        .join(': ');
      items.push({
        id: `part-${i + 1}`,
        level: 0,
        text: label || 'بخش جدید',
        lineNumber: i + 1,
        previewHeadingIndex: -1,
      });
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const cleanText = headingMatch[2]
        .replace(/[*_`~]/g, '')
        .replace(/\[\^[^\]]+\]/g, '')
        .trim();
      items.push({
        id: `h-${i + 1}`,
        level,
        text: cleanText,
        lineNumber: i + 1,
        previewHeadingIndex: previewHeadingIdx++,
      });
    }
  }

  return items;
}

export const DocumentOutline: React.FC<DocumentOutlineProps> = ({
  markdown,
  onJumpToItem,
  onClose,
}) => {
  const [filter, setFilter] = useState('');
  const items = useMemo(() => extractOutlineItems(markdown), [markdown]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => it.text.toLowerCase().includes(q));
  }, [items, filter]);

  return (
    <aside className="outline-rail" aria-label="ساختار سند">
      <div className="outline-header">
        <div className="outline-title">
          <ListTree size={14} />
          <span>فهرست فصل‌ها ({items.length})</span>
        </div>
        <button
          type="button"
          className="outline-close-btn"
          title="بستن پنل فهرست"
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>

      {items.length > 6 && (
        <div className="outline-search">
          <Search size={12} />
          <input
            type="text"
            placeholder="جست‌وجوی تیتر..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      )}

      <div className="outline-list">
        {filtered.length === 0 ? (
          <div className="outline-empty">
            {items.length === 0
              ? 'هیچ تیتری (# یا ##) در متن پیدا نشد.'
              : 'موردی با این عنوان پیدا نشد.'}
          </div>
        ) : (
          filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`outline-item outline-lvl-${item.level}`}
              title={`پرش به خط ${item.lineNumber}`}
              onClick={() => onJumpToItem(item)}
            >
              <span className="outline-item-text">{item.text}</span>
              <span className="outline-item-line">{item.lineNumber}</span>
            </button>
          ))
        )}
      </div>
    </aside>
  );
};
