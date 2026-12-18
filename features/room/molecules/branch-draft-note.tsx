"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import type { NoteStyle } from "@/contracts/note-style";
import {
  NOTE_CONTENT_MAX_LENGTH,
  type NoteColor,
} from "@/contracts/room-protocol";
import { bubbleNoteSize, StickyNote } from "@/features/notes";

export type BranchDraftNext = "child" | "sibling";

export type BranchDraftNoteProps = {
  color: NoteColor;
  shape: NoteStyle;
  /** 書いて確定した。next は続けて足す先（Tab は子、Enter は兄弟、Esc・外を押したときは null）。 */
  // 外を押して閉じたときは { stay: true }。送れなかったら false を返し、書いた文を残す。
  onConfirm: (
    content: string,
    next: BranchDraftNext | null,
    close?: { stay: boolean },
  ) => boolean;
  /** 空のまま確定した（Esc・外を押したときも）。書きかけを捨てる。 */
  onCancel: (close?: { stay: boolean }) => void;
};

const LINE_HEIGHT = Math.ceil(NOTE_DEFAULT_FONT_SIZE * 1.5);

/**
 * 枝の先に足す、まだ板に出していない付箋。出たときから付箋の中で書け、Enter で確定して兄弟へ、
 * Tab で確定して子へ進む。Esc は確定だけして止まる。空のままなら捨てる（板には何も残さない）。
 */
export function BranchDraftNote({
  color,
  shape,
  onConfirm,
  onCancel,
}: BranchDraftNoteProps) {
  const t = useTranslations("app.freeBoard.branch");
  const [content, setContent] = useState("");
  // Enter・Tab・Esc で終えた後の blur で、もう一度送らない。
  const settledRef = useRef(false);
  // 人が書きかけの外を押した・Shift+Tab で出たときだけ、外れたら閉じる。画面がフォーカスを
  // ほかへ移したとき（部屋を開いた直後など）は閉じずに取り戻す。
  const leavingRef = useRef(false);
  const reclaimedRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const note = textareaRef.current?.closest(
        '[data-testid="branch-draft-note"]',
      );
      if (!(event.target instanceof Node) || !note?.contains(event.target))
        leavingRef.current = true;
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);
  const settle = (
    value: string,
    next: BranchDraftNext | null,
    stay = false,
  ) => {
    if (settledRef.current) return;
    settledRef.current = true;
    const trimmed = value.trim();
    if (trimmed === "") {
      if (stay) onCancel({ stay });
      else onCancel();
      return;
    }
    const sent = stay
      ? onConfirm(trimmed, next, { stay })
      : onConfirm(trimmed, next);
    // 送れなかったら書いた文を残し、もう一度確定できるようにする。
    if (!sent) settledRef.current = false;
  };
  const bubble =
    shape === "bubble"
      ? bubbleNoteSize(content, NOTE_DEFAULT_FONT_SIZE, { bottomSpace: 8 })
      : null;
  return (
    <StickyNote
      noteId="branch-draft"
      isSelected
      color={color}
      shape={shape}
      width={bubble?.width}
      height={bubble?.height}
      testId="branch-draft-note"
      data-editing
    >
      <textarea
        // 出たときから書けるようにする（キーボードだけで枝を足し続けるため）。
        // biome-ignore lint/a11y/noAutofocus: 枝を足す操作で出した欄なので、そのまま書き始める。
        autoFocus
        ref={textareaRef}
        value={content}
        maxLength={NOTE_CONTENT_MAX_LENGTH}
        aria-label={t("growLabel")}
        onChange={(event) => setContent(event.target.value)}
        aria-keyshortcuts="Enter Tab Escape"
        // 外を押したときは、押した先から選択とフォーカスを奪わない。
        // 変換の確定と同じ時に外を押しても字を落とさないよう、欄の今の値を読む。
        onBlur={(event) => {
          if (settledRef.current) return;
          // 別の窓へ移ったときはそのまま残し、戻ってきたら続けて書ける。
          if (!leavingRef.current && !document.hasFocus()) return;
          // 行き先なくフォーカスが外れた（開いた直後に画面が外した）ときだけ、1 回取り戻す。
          // ほかの欄・ダイアログへ移したときは取り合わない。
          const target = event.relatedTarget;
          if (
            !leavingRef.current &&
            !reclaimedRef.current &&
            (target === null || target === document.body)
          ) {
            reclaimedRef.current = true;
            event.currentTarget.focus({ preventScroll: true });
            return;
          }
          settle(event.currentTarget.value, null, true);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          // 盤面のショートカット（削除・道具の持ち替えなど）に渡さない。
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            settle(event.currentTarget.value, null);
            return;
          }
          if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
            event.preventDefault();
            settle(event.currentTarget.value, "sibling");
            return;
          }
          if (event.key === "Tab" && event.shiftKey) {
            leavingRef.current = true;
            return;
          }
          if (event.key === "Tab" && !event.shiftKey) {
            event.preventDefault();
            settle(event.currentTarget.value, "child");
          }
        }}
        className={`min-h-0 flex-1 resize-none bg-transparent pt-2 text-foreground outline-none ${
          bubble ? "px-3 pb-2 font-bold [word-break:break-all]" : "px-2 pb-2"
        }`}
        style={{
          fontSize: `${NOTE_DEFAULT_FONT_SIZE}px`,
          lineHeight: `${LINE_HEIGHT}px`,
        }}
      />
    </StickyNote>
  );
}

/**
 * 確定して送り、まだ板に届いていない枝の先の付箋。書いた文をそのまま見せ、届いた付箋と入れ替わる。
 * 触れない（届くまでは選んだり動かしたりできない）。
 */
export function BranchPendingNote({
  color,
  shape,
  content,
  width,
  height,
}: {
  color: NoteColor;
  shape: NoteStyle;
  content: string;
  width: number;
  height: number;
}) {
  const bubble = shape === "bubble";
  return (
    <StickyNote
      noteId="branch-pending"
      color={color}
      shape={shape}
      width={width}
      height={height}
    >
      <p
        className={`min-h-0 flex-1 overflow-hidden whitespace-pre-wrap pt-2 text-foreground ${
          bubble ? "px-3 pb-2 font-bold [word-break:break-all]" : "px-2 pb-2"
        }`}
        style={{
          fontSize: `${NOTE_DEFAULT_FONT_SIZE}px`,
          lineHeight: `${LINE_HEIGHT}px`,
        }}
      >
        {content}
      </p>
    </StickyNote>
  );
}
