import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import type { TextDirection } from '../types/book';

export interface MarkdownEditorHandle {
  insertSnippet: (before: string, after?: string, placeholder?: string) => void;
  /** Inserts `[^N]` at cursor without breaking the current line, and appends `[^N]: ` at the end of the document. */
  insertFootnote: () => void;
  scrollToLine: (lineNumber: number) => void;
}

interface MarkdownEditorProps {
  value: string;
  direction: TextDirection;
  fontFamily: string;
  onChange: (nextValue: string) => void;
  onDropImage?: (file: File) => void;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  ({ value, direction, fontFamily, onChange, onDropImage }, ref) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const themeCompartment = useRef(new Compartment());
    const onChangeRef = useRef(onChange);
    const onDropImageRef = useRef(onDropImage);

    onChangeRef.current = onChange;
    onDropImageRef.current = onDropImage;

    const buildTheme = (dir: TextDirection, font: string) =>
      EditorView.theme({
        '&': {
          height: '100%',
          fontSize: '14px',
          fontFamily: `"${font}", "Vazirmatn", system-ui, sans-serif`,
          direction: dir,
        },
        '.cm-scroller': {
          overflow: 'auto',
          lineHeight: '1.85',
          fontFamily: `"${font}", "Vazirmatn", system-ui, sans-serif`,
        },
        '.cm-content': {
          padding: '16px 18px',
          textAlign: dir === 'rtl' ? 'right' : 'left',
          caretColor: '#2563eb',
        },
        '.cm-gutters': {
          backgroundColor: '#f8fafc',
          color: '#94a3b8',
          border: 'none',
          borderInlineEnd: '1px solid #e2e8f0',
        },
        '.cm-activeLine': {
          backgroundColor: '#f1f5f988',
        },
      });

    useImperativeHandle(ref, () => ({
      insertSnippet: (before: string, after = '', placeholder = '') => {
        const view = viewRef.current;
        if (!view) return;
        const sel = view.state.selection.main;
        const selected = view.state.sliceDoc(sel.from, sel.to) || placeholder;
        const insertText = `${before}${selected}${after}`;
        const cursorPos = sel.from + before.length + selected.length;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: insertText },
          selection: { anchor: cursorPos },
          scrollIntoView: true,
        });
        view.focus();
      },
      insertFootnote: () => {
        const view = viewRef.current;
        if (!view) return;
        const docText = view.state.doc.toString();
        const existingNums = Array.from(docText.matchAll(/\[\^(\d+)\]/g)).map((m) =>
          Number(m[1])
        );
        const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
        const marker = `[^${nextNum}]`;
        const defPrefix = docText.endsWith('\n\n')
          ? ''
          : docText.endsWith('\n')
            ? '\n'
            : '\n\n';
        const definition = `${defPrefix}[^${nextNum}]: متن پانوشت ${nextNum}\n`;

        const sel = view.state.selection.main;
        const docEnd = view.state.doc.length;

        // Atomic dual change: insert inline reference at cursor (keeping the rest of the line intact!)
        // and append the footnote definition cleanly at the end of the document.
        view.dispatch({
          changes: [
            { from: sel.from, to: sel.to, insert: marker },
            { from: docEnd, to: docEnd, insert: definition },
          ],
          selection: { anchor: sel.from + marker.length },
          scrollIntoView: true,
        });
        view.focus();
      },
      scrollToLine: (lineNumber: number) => {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
        });
        view.focus();
      },
    }));

    useEffect(() => {
      if (!hostRef.current) return;

      const pageBreakShortcut = keymap.of([
        {
          key: 'Mod-Enter',
          run: (view) => {
            const pos = view.state.selection.main.from;
            const snippet = '\n<!-- pagebreak -->\n';
            view.dispatch({
              changes: { from: pos, to: pos, insert: snippet },
              selection: { anchor: pos + snippet.length },
              scrollIntoView: true,
            });
            return true;
          },
        },
      ]);

      const state = EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          drawSelection(),
          history(),
          markdown(),
          highlightSelectionMatches(),
          EditorView.lineWrapping,
          pageBreakShortcut,
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
          themeCompartment.current.of(buildTheme(direction, fontFamily)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
          EditorView.domEventHandlers({
            drop: (event) => {
              const file = event.dataTransfer?.files?.[0];
              if (file && file.type.startsWith('image/') && onDropImageRef.current) {
                event.preventDefault();
                onDropImageRef.current(file);
                return true;
              }
              return false;
            },
          }),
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

    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: themeCompartment.current.reconfigure(buildTheme(direction, fontFamily)),
      });
    }, [direction, fontFamily]);

    return <div ref={hostRef} className="cm-editor-host" />;
  }
);

MarkdownEditor.displayName = 'MarkdownEditor';
