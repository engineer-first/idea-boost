import { useLocale } from "next-intl";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import type { Note } from "./notes-reducer";
import { isComposerNoteSaved, useComposerDraft } from "./use-composer-draft";
import { useComposerVoiceText } from "./use-composer-voice-text";
import { speechLangFor } from "./voice-text";

/**
 * 書く欄の文を、失わずに付箋にする。Enter のたびに欄を空け、保存は 1 枚ずつ順に送る。
 * 保存できなかった文は欄に戻し、書きかけはタブの中に残す。
 */
export function useNoteComposer({
  notes,
  listedNotes,
  canCreateNote,
  canSend,
  creationPending,
  creationReceipt,
  context,
  draftKey,
  draftPhase,
  onAdd,
  onCreated,
}: {
  /** 本人の付箋（共有した物も含む）。送った文が付箋になったかを見る。 */
  notes: readonly Note[];
  /** 一覧に出ている付箋。 */
  listedNotes: readonly Note[];
  canCreateNote: boolean;
  /** 今、付箋として送れるか。送れない間も書くことはできる。 */
  canSend: boolean;
  creationPending: boolean;
  creationReceipt: { operationId: string; noteId: string } | undefined;
  /** 書いているステップ。送るまでに変わったら、付箋にせず欄に戻す。 */
  context: string | undefined;
  draftKey: string | undefined;
  draftPhase: number | undefined;
  onAdd: (content: string) => string | null;
  /** この欄で書いた付箋が、一覧に出た。 */
  onCreated: (noteId: string) => void;
}) {
  const [value, setValue] = useState("");
  const speechLang = speechLangFor(useLocale());
  const composingRef = useRef(false);
  const voice = useComposerVoiceText({ speechLang, composingRef, setValue });
  // 入力欄は Enter のたびに空ける。保存は 1 枚ずつなので、返事を待つ文と、続けて Enter した文を控える。
  const pendingRef = useRef<{
    operationId: string;
    content: string;
    knownNoteIds: readonly string[];
  } | null>(null);
  const queueRef = useRef<{ content: string; context: string | undefined }[]>(
    [],
  );
  const wasCreationPendingRef = useRef(creationPending);
  const createdIdRef = useRef<string | null>(null);
  // 日本語を変換している間に保存できなかった文。変換を壊さないよう、変換が終わってから欄に戻す。
  const unsavedRef = useRef<string[]>([]);
  const flushUnsaved = useCallback(() => {
    const unsaved = unsavedRef.current;
    if (unsaved.length === 0 || composingRef.current) return;
    unsavedRef.current = [];
    // 書き始めた次の文を消さず、前の文とつながらないよう行を分ける。
    setValue((current) =>
      [...unsaved, ...(current ? [current] : [])].join("\n"),
    );
  }, []);
  const send = useCallback(
    (content: string): boolean => {
      const operationId = onAdd(content);
      if (!operationId) return false;
      pendingRef.current = {
        operationId,
        content,
        knownNoteIds: notes.map((note) => note.id),
      };
      return true;
    },
    [notes, onAdd],
  );

  useLayoutEffect(() => {
    const settled = wasCreationPendingRef.current && !creationPending;
    wasCreationPendingRef.current = creationPending;
    const pending = pendingRef.current;
    if (pending && pending.operationId === creationReceipt?.operationId) {
      pendingRef.current = null;
      createdIdRef.current = creationReceipt.noteId;
    } else if (pending && settled) {
      pendingRef.current = null;
      // 返事だけ届かなかったときは、つなぎ直した後の一覧に付箋がある。二重に書かせない。
      if (!isComposerNoteSaved(pending, notes)) {
        unsavedRef.current.push(
          pending.content,
          ...queueRef.current.map(({ content }) => content),
        );
        queueRef.current = [];
      }
    }

    const queued = queueRef.current;
    const next = queued[0];
    if (next && !creationPending && !pendingRef.current) {
      const sent =
        canSend &&
        // 書いた後にステップが変わったら、別のステップの付箋にしない。
        next.context === context &&
        send(next.content);
      if (sent) queued.shift();
      else
        unsavedRef.current.push(
          ...queued.splice(0).map(({ content }) => content),
        );
    }
    flushUnsaved();
  }, [
    notes,
    creationPending,
    creationReceipt,
    context,
    canSend,
    send,
    flushUnsaved,
  ]);

  useLayoutEffect(() => {
    const createdId = creationReceipt?.noteId;
    if (!createdId || createdIdRef.current !== createdId) return;
    if (!listedNotes.some((note) => note.id === createdId)) return;
    createdIdRef.current = null;

    onCreated(createdId);
  }, [creationReceipt, listedNotes, onCreated]);

  useComposerDraft({
    draftKey,
    phase: draftPhase,
    ready: canCreateNote,
    ownNotes: notes,
    getDraft: () => {
      const pending = pendingRef.current;
      return {
        text: [
          ...unsavedRef.current,
          ...queueRef.current.map(({ content }) => content),
          value,
        ]
          .filter(Boolean)
          .join("\n"),
        sending: pending && {
          content: pending.content,
          knownNoteIds: [...pending.knownNoteIds],
        },
      };
    },
    onRestore: (text) =>
      setValue((current) => (current ? `${text}\n${current}` : text)),
  });

  const endComposition = () => {
    composingRef.current = false;
    flushUnsaved();
    // 変換を確定した input は compositionend より前に届く。待たせず足しても確定した文の後ろに並ぶ。
    voice.flush();
  };

  return {
    value,
    /** 聞き取りの途中の文のうち、欄の文の続きに見せる分。 */
    interimTail: voice.interimTail(value),
    onVoiceText: voice.add,
    onVoiceInterim: voice.setInterim,
    onChange: (next: string) => {
      voice.noteEdited(next);
      setValue(next);
    },
    onCompositionStart: () => {
      composingRef.current = true;
    },
    onCompositionEnd: endComposition,
    // 変換を終えずに離れたとき（compositionend が来ない）も、待たせた文を足す。
    onBlur: endComposition,
    onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (
        event.key !== "Enter" ||
        event.shiftKey ||
        event.nativeEvent.isComposing ||
        event.keyCode === 229 ||
        composingRef.current
      )
        return;
      event.preventDefault();
      if (
        event.repeat ||
        event.altKey ||
        (event.ctrlKey && event.metaKey) ||
        !value.trim() ||
        !canSend
      )
        return;
      if (creationPending || pendingRef.current)
        queueRef.current.push({ content: value, context });
      else if (!send(value)) return;
      if (voice.takeForNote(value))
        void captureAnalyticsEvent("voice_input_note_added", {});
      setValue("");
    },
  };
}

export type NoteComposerState = ReturnType<typeof useNoteComposer>;
