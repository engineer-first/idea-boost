"use client";

import { ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { NoteStyle } from "@/contracts/note-style";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import {
  isComposerNoteSaved,
  type Note,
  useComposerDraft,
} from "@/features/notes";
import { useKeyboardLift } from "../logic/use-keyboard-inset";
import styles from "./free-board-composer.module.css";

export type FreeBoardComposerProps = {
  // 書いた文を板に出す。出せなかったときは null を返し、欄に文を残す。
  onAdd: (content: string) => string | null;
  disabled: boolean;
  // サーバーの返事待ちの間 true。返事が来て作れた付箋の受領が届かなければ、書いた文を戻す。
  pending?: boolean;
  receipt?: { operationId: string; noteId: string };
  // 板に出る形。ふきだし型の部屋では欄の言葉も「ふきだし」にそろえる。
  noteStyle?: NoteStyle;
  /** 渡すと、書きかけをこの鍵でタブの中に残し、再読み込みの後に戻す。 */
  draftKey?: string;
  /** 本人の付箋。送った文が付箋になったかを見る。 */
  ownNotes?: readonly Note[];
};

// フリーボードにはフェーズが無い。
const FREE_BOARD_PHASE = 0;
const NO_NOTES: readonly Note[] = [];

// フリーボードで付箋（ふきだし型の部屋ではふきだし）を書く欄。書いて Enter で、すぐ全員の板に出る。置き場所はアプリが決める。
// 付箋に名前は出さない（ADR 0037 の「全員が同じ」に合わせ、誰が書いたかで見え方を変えない）。
export function FreeBoardComposer({
  onAdd,
  disabled,
  pending = false,
  receipt,
  noteStyle = "sticky",
  draftKey,
  ownNotes = NO_NOTES,
}: FreeBoardComposerProps) {
  const t = useTranslations("app.freeBoard.composer");
  const [value, setValue] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  // スマホで書いている間は、キーボードに隠れないよう欄をキーボードのすぐ上へ持ち上げる。
  const [writing, setWriting] = useState(false);
  const lift = useKeyboardLift(form, writing);
  const inputId = useId();
  const content = value.trim();
  const sent = useRef<{
    operationId: string;
    content: string;
    knownNoteIds: string[];
  } | null>(null);
  const wasPending = useRef(pending);
  // 日本語を変換している間に欄を書き換えると変換が壊れるので、戻す文を変換が終わるまで控える。
  const composing = useRef(false);
  const unsaved = useRef<string[]>([]);
  const flushUnsaved = useCallback(() => {
    const contents = unsaved.current;
    if (contents.length === 0 || composing.current) return;
    unsaved.current = [];
    // 書き始めた次の文を消さず、前の文とつながらないよう行を分ける。
    setValue((current) =>
      [...contents, ...(current ? [current] : [])].join("\n"),
    );
  }, []);

  useEffect(() => {
    const settled = wasPending.current && !pending;
    wasPending.current = pending;
    const last = sent.current;
    if (!settled || !last) return;
    sent.current = null;
    if (receipt?.operationId === last.operationId) return;
    // 返事だけ届かなかったときは、つなぎ直した後の板に付箋がある。二重に書かせない。
    if (isComposerNoteSaved(last, ownNotes)) return;
    unsaved.current.push(last.content);
    flushUnsaved();
  }, [pending, receipt, ownNotes, flushUnsaved]);

  useComposerDraft({
    draftKey,
    phase: FREE_BOARD_PHASE,
    ready: !disabled,
    ownNotes,
    getDraft: () => ({
      text: [...unsaved.current, value].filter(Boolean).join("\n"),
      sending: sent.current && {
        content: sent.current.content,
        knownNoteIds: sent.current.knownNoteIds,
      },
    }),
    onRestore: (text) =>
      setValue((current) => (current ? `${text}\n${current}` : text)),
  });

  function post(): void {
    if (disabled || content === "") return;
    const operationId = onAdd(content);
    if (operationId === null) return;
    sent.current = {
      operationId,
      content,
      knownNoteIds: ownNotes.map((note) => note.id),
    };
    setValue("");
    input.current?.focus();
  }

  return (
    <form
      ref={form}
      className={`${styles.composer} board-hud`}
      data-testid="free-board-composer"
      style={lift > 0 ? { transform: `translateY(${-lift}px)` } : undefined}
      onFocus={() => setWriting(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setWriting(false);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        post();
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        {t(`${noteStyle}.label`)}
      </label>
      <textarea
        ref={input}
        id={inputId}
        rows={1}
        className={styles.input}
        value={value}
        maxLength={NOTE_CONTENT_MAX_LENGTH}
        placeholder={t(`${noteStyle}.placeholder`)}
        onChange={(event) => setValue(event.target.value)}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          flushUnsaved();
        }}
        onBlur={() => {
          // 変換の途中で欄を離れると compositionend が来ないことがある。控えた文をここで戻す。
          composing.current = false;
          flushUnsaved();
        }}
        onKeyDown={(event) => {
          if (
            event.key !== "Enter" ||
            event.shiftKey ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229
          )
            return;
          event.preventDefault();
          post();
        }}
      />
      <button
        type="submit"
        className={styles.submit}
        aria-label={t("submit")}
        disabled={disabled || content === ""}
        // 押しても書く欄からフォーカスを外さない。iOS ではキーボードが閉じず、欄も下がらない。
        onMouseDown={(event) => event.preventDefault()}
      >
        <ArrowUp aria-hidden />
      </button>
    </form>
  );
}
