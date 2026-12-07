"use client";

import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { useEffect, useRef } from "react";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { PRD_SECTION_BODY_MAX } from "@/contracts/outcome-prd";

export type PrdSectionEditorProps = {
  /** 節の本文。ほかの人の打った文字もここへ届く。 */
  text: Y.Text;
  /** 相手のカーソル。無ければ自分のカーソルも送らない。 */
  awareness: Awareness | null;
  labelledBy: string;
  describedBy?: string;
  /** 開いた直後に入力欄へ移る。 */
  autoFocus?: boolean;
  /** 書けなくなった（サーバーが閉じた）とき。本文は読めるまま残す。 */
  readOnly?: boolean;
};

// 色は DESIGN.md の名前（CSS 変数）で書く。相手のカーソルの色は付箋の色で、y-codemirror.next が当てる。
const theme = EditorView.theme({
  "&": { fontSize: "inherit", backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  // 折り返すので横にはみ出さない。1 行目の相手の名前の札が欄の上に出られるよう、切り取らない。
  ".cm-scroller": {
    fontFamily: "inherit",
    lineHeight: "1.75rem",
    overflow: "visible",
  },
  ".cm-content": { padding: "0", minHeight: "5.25rem", caretColor: "auto" },
  ".cm-line": { padding: "0" },
  // 相手の名前は、触れなくても常に出す（誰がどこを書いているかを見せる）。
  // 白地に本文色で読みやすくし、縁をカーソルと同じ色（border-color を受け継ぐ）にする。
  // 下の文字を押せるよう札はクリックを通し、長い名前は省略して横にはみ出さない。
  ".cm-ySelectionInfo": {
    opacity: "1",
    color: "var(--foreground)",
    backgroundColor: "var(--background)",
    border: "1px solid",
    borderColor: "inherit",
    fontFamily: "inherit",
    fontSize: "0.75rem",
    borderRadius: "0.25rem",
    top: "-1.25rem",
    padding: "0 0.25rem",
    pointerEvents: "none",
    maxWidth: "8rem",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  ".cm-ySelectionCaret": { borderLeftWidth: "2px", borderRightWidth: "0" },
});

// 自分が打った・貼った分だけを上限で止める。届いた文字（サーバーが上限で切る）は止めない。
const limit = EditorState.changeFilter.of(
  (transaction) =>
    !transaction.isUserEvent("input") ||
    transaction.newDoc.length <= PRD_SECTION_BODY_MAX ||
    transaction.newDoc.length <= transaction.startState.doc.length,
);

// 相手の名前の札は本文の文字ではないので、読み上げから外す（札は描き直されるたびに付け直す）。
const hideCaretLabels = EditorView.updateListener.of((update) => {
  for (const caret of update.view.contentDOM.querySelectorAll(
    ".cm-ySelectionCaret:not([aria-hidden])",
  ))
    caret.setAttribute("aria-hidden", "true");
});

/** PRD の 1 つの節を、ほかの人と同じ文を同時に打てる入力欄。相手のカーソルと名前も出す。 */
export function PrdSectionEditor({
  text,
  awareness,
  labelledBy,
  describedBy,
  autoFocus = false,
  readOnly = false,
}: PrdSectionEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const focusOnMount = useRef(autoFocus);

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [
          yCollab(text, awareness),
          keymap.of(yUndoManagerKeymap),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-labelledby": labelledBy,
            "aria-multiline": "true",
            "aria-readonly": String(readOnly),
            ...(describedBy ? { "aria-describedby": describedBy } : {}),
          }),
          limit,
          theme,
          hideCaretLabels,
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ],
      }),
    });
    if (focusOnMount.current) {
      focusOnMount.current = false;
      view.focus();
    }
    return () => view.destroy();
  }, [text, awareness, labelledBy, describedBy, readOnly]);

  return (
    <div
      ref={host}
      className="min-h-24 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base focus-within:ring-2 focus-within:ring-ring"
    />
  );
}
