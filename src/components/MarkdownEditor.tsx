import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import type { TextDirection } from '../types/book';

export interface MarkdownEditorHandle {
  insertSnippet: (before: string, after?: string, placeholderText?: string) => void;
  focus: () => void;
}

interface MarkdownEditorProps {
  value: string;
  direction: TextDirection;
  fontFamily: string;
  onChange: (nextValue: string) => void;
  onDropImage: (file: File) => void;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  ({ value, direction, fontFamily, onChange, onDropImage }, ref) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const themeCompartmentRef = useRef(new Compartment());
    const onChangeRef = useRef(onChange);
    const onDropImageRef = useRef(onDropImage);

    onChangeRef.current = onChange;
    onDropImageRef.current = onDropImage;

    const buildDynamicTheme = (dir: TextDirection, font: string) =>
      EditorView.theme({
        '&': {
          height: '100%',
          fontSize: '14px',
          backgroundColor: '#ffffff',
          color: '#0f172a',
        },
        '.cm-scroller': {
          fontFamily: `"${font}", "Vazirmatn", monospace`,
          lineHeight: '1.85',
          overflow: 'auto',
        },
        '.cm-content': {
          direction: dir,
          textAlign: dir === 'rtl' ? 'right' : 'left',
          padding: '16px 14px',
        },
        '.cm-gutters': {
          backgroundColor: '#f8fafc',
          color: '#94a3b8',
          border: 'none',
          borderInlineEnd: '1px solid #e2e8f0',
          direction: 'ltr',
        },
        '.cm-activeLine': {
          backgroundColor: '#f8fafc',
        },
        '&.cm-focused': {
          outline: 'none',
        },
      });

    useEffect(() => {
      if (!hostRef.current) return;

      const state = EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          EditorView.lineWrapping,
          markdown(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          cmPlaceholder('متن Markdown خود را اینجا بنویسید، فایل .md وارد کنید، یا تصویر را بکشید و رها کنید...'),
          keymap.of([
            {
              key: 'Mod-Enter',
              run: (view) => {
                const pos = view.state.selection.main.head;
                const snippet = '\n<!-- pagebreak -->\n';
                view.dispatch({
                  changes: { from: pos, to: pos, insert: snippet },
                  selection: { anchor: pos + snippet.length },
                });
                return true;
              },
            },
            ...searchKeymap,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
          EditorView.domEventHandlers({
            dragover: (event) => {
              event.preventDefault();
            },
            drop: (event) => {
              const file = event.dataTransfer?.files?.[0];
              if (file && file.type.startsWith('image/')) {
                event.preventDefault();
                onDropImageRef.current(file);
                return true;
              }
              return false;
            },
          }),
          themeCompartmentRef.current.of(buildDynamicTheme(direction, fontFamily)),
        ],
      });

      const view = new EditorView({
        state,
        parent: hostRef.current,
      });
      viewRef.current = view;

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync external value changes (project switch, import MD, ZIP restore)
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current !== value) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
      }
    }, [value]);

    // Dynamically update RTL/LTR & uploaded font family without recreating editor
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: themeCompartmentRef.current.reconfigure(buildDynamicTheme(direction, fontFamily)),
      });
    }, [direction, fontFamily]);

    useImperativeHandle(ref, () => ({
      insertSnippet(before: string, after = '', placeholderText = '') {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        const selected = view.state.sliceDoc(from, to) || placeholderText;
        const insert = before + selected + after;
        view.dispatch({
          changes: { from, to, insert },
          selection: { anchor: from + before.length + selected.length },
        });
        view.focus();
      },
      focus() {
        viewRef.current?.focus();
      },
    }));

    return <div ref={hostRef} className="cm-editor-host" />;
  }
);

MarkdownEditor.displayName = 'MarkdownEditor';
