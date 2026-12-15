"use client";
import { indentWithTab } from "@codemirror/commands";
/**
 * A C code editor (CodeMirror 6), coloured with the site's own tokens so it
 * follows light/dark mode and each student's palette.
 *
 * Tab indents, as students expect in an editor. To leave the editor with the
 * keyboard: Esc, then Tab (CodeMirror's escape from its Tab handling, so the
 * editor is never a keyboard trap: WCAG 2.1.2). The hint under it says so.
 */
import { cpp } from "@codemirror/lang-cpp";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { basicSetup } from "codemirror";
import { useEffect, useRef } from "react";

const theme = EditorView.theme({
  "&": { backgroundColor: "var(--paper-light)", color: "var(--ink)", fontSize: "15px", height: "100%" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6" },
  ".cm-content": { caretColor: "var(--ink)", padding: "12px 0" },
  ".cm-gutters": { backgroundColor: "var(--paper)", color: "var(--ink-3)", border: "none", borderRight: "1px solid var(--rule)" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklab, var(--pen-blue) 7%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "color-mix(in oklab, var(--pen-blue) 12%, transparent)", color: "var(--ink)" },
  "&.cm-focused": { outline: "none" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in oklab, var(--pen-blue) 25%, transparent) !important",
  },
  ".cm-cursor": { borderLeftColor: "var(--ink)", borderLeftWidth: "2px" },
  ".cm-matchingBracket": { backgroundColor: "color-mix(in oklab, var(--marker) 45%, transparent)", outline: "none" },
});

// syntax colours from the page tokens: readable in light and dark
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.modifier], color: "var(--pen-blue)", fontWeight: "600" },
  { tag: [t.typeName, t.standard(t.typeName)], color: "var(--moss)" },
  { tag: [t.string, t.character], color: "var(--pen-red)" },
  { tag: [t.number, t.bool], color: "var(--amber)" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--ink-3)", fontStyle: "italic" },
  { tag: [t.processingInstruction, t.meta], color: "var(--ink-2)" },
  { tag: [t.function(t.variableName)], color: "var(--ink)", fontWeight: "600" },
]);

export function CodeEditor({
  value,
  onChange,
  label,
  minHeight = "22rem",
  readOnly = false,
}: {
  value: string;
  onChange?: (v: string) => void;
  label: string;
  minHeight?: string;
  readOnly?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  // create once
  // biome-ignore lint/correctness/useExhaustiveDependencies: the editor owns its text after mount; `value` updates are synced below
  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup, // line numbers, undo history, bracket matching, auto-indent, search
          cpp(),
          keymap.of([indentWithTab]),
          theme,
          syntaxHighlighting(highlight),
          EditorState.readOnly.of(readOnly),
          EditorView.contentAttributes.of({ "aria-label": label }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) changed.current?.(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
  }, [readOnly, label]);

  // outside changes (Reset to starter code, a restored draft) replace the text
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  return (
    <div>
      <div
        ref={host}
        className="overflow-hidden rounded-lg border border-rule-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-pen [&_.cm-editor]:h-full"
        style={{ minHeight, height: minHeight }}
      />
      {!readOnly && <p className="mt-1.5 text-sm text-ink-3">Tab indents. To move on with the keyboard, press Esc and then Tab.</p>}
    </div>
  );
}
