"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";

export type NoteEditCardProps = {
  noteId: string;
  color: NoteColor;
  initialContent: string;
  onDraftChange?: (noteId: string, content: string) => void;
  onDraftCompositionStart?: (noteId: string) => void;
  onDraftCompositionEnd?: (noteId: string, content: string) => void;
  /** 完了で閉じるときに、直した本文を渡す。 */
  onDone: (content: string) => void;
};

// 画面の下端から、キーボード（とブラウザの下のバー）が占める高さ。
// visualViewport が無い環境では 0 として、画面の下端に置く。
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      setInset(
        Math.max(
          0,
          Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
        ),
      );
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

// スマホ縦で盤面の付箋を直すときの大きなカード（C1）。盤面の倍率に左右されず、
// キーボードのすぐ上に 16px の文字で書ける。どの付箋かは作者色で示し、閉じると元の付箋に戻る。
export function NoteEditCard({
  noteId,
  color,
  initialContent,
  onDraftChange,
  onDraftCompositionStart,
  onDraftCompositionEnd,
  onDone,
}: NoteEditCardProps) {
  const t = useTranslations("app.boardSheet");
  const [content, setContent] = useState(initialContent);
  const composingRef = useRef(false);
  // 変換中に完了を押したら、変換の確定を待ってから完了する。
  const finishAfterCompositionRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inset = useKeyboardInset();
  const style = NOTE_COLOR_STYLES[color];
  // 外れるときの後始末で最新の値を使うため、ref に写す。
  const latestRef = useRef({ noteId, onDraftCompositionEnd });
  latestRef.current = { noteId, onDraftCompositionEnd };
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    // 変換中のまま外れる（タイマーの一時停止・除外・ステップの変更）と compositionend が
    // 届かず、下書きが「変換中」のまま残って保存されない。外れる前に変換を終わらせる。
    return () => {
      if (!composingRef.current) return;
      composingRef.current = false;
      const { noteId: id, onDraftCompositionEnd: end } = latestRef.current;
      end?.(id, textarea.value);
    };
  }, []);
  function finish() {
    if (composingRef.current) {
      finishAfterCompositionRef.current = true;
      // 入力欄から外して変換を確定させる（iOS はボタンを押しても外れない）。
      textareaRef.current?.blur();
      return;
    }
    const value = textareaRef.current?.value ?? content;
    onDraftChange?.(noteId, value);
    onDone(value);
  }
  return createPortal(
    <section
      role="dialog"
      aria-modal="false"
      aria-label={t("editLabel")}
      data-testid="note-edit-card"
      data-board-native-control=""
      // キーボードを下げて画面の下端に付いたときは、「完了」がホームバーに重ならないよう
      // 下端の安全領域を空ける。キーボードの上にいる間は空けない。
      className={`pointer-events-auto fixed inset-x-0 z-50 flex flex-col gap-2 rounded-t-xl bg-background p-3 shadow-tool ${inset > 0 ? "" : "pb-[max(0.75rem,env(safe-area-inset-bottom))]"}`}
      style={{ bottom: inset }}
      onKeyDown={(event) => {
        // 「完了」にフォーカスがあるときも、Escape で完了する。
        if (
          event.key !== "Escape" ||
          event.target === textareaRef.current ||
          event.nativeEvent.isComposing
        )
          return;
        event.preventDefault();
        finish();
      }}
    >
      <textarea
        ref={textareaRef}
        aria-label={t("editLabel")}
        value={content}
        maxLength={NOTE_CONTENT_MAX_LENGTH}
        rows={5}
        className="max-h-[40dvh] min-h-32 w-full resize-none rounded-note p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{
          backgroundColor: style.backgroundColor,
          color: style.foregroundColor,
        }}
        onChange={(event) => {
          setContent(event.target.value);
          onDraftChange?.(noteId, event.target.value);
        }}
        onCompositionStart={() => {
          composingRef.current = true;
          onDraftCompositionStart?.(noteId);
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          setContent(event.currentTarget.value);
          onDraftCompositionEnd?.(noteId, event.currentTarget.value);
          if (finishAfterCompositionRef.current) {
            finishAfterCompositionRef.current = false;
            finish();
          }
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          // 盤面の付箋と同じく、Escape は取り消しではなく編集の完了にする。
          if (event.key === "Escape") {
            event.preventDefault();
            finish();
          }
        }}
      />
      <Button
        type="button"
        className="h-11 w-full text-base [&_svg:not([class*='size-'])]:size-5"
        onClick={finish}
      >
        <Check aria-hidden="true" />
        {t("done")}
      </Button>
    </section>,
    document.body,
  );
}
