"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { NoteColor } from "@/contracts/room-protocol";
import { flyNoteToList } from "./fly-note-to-list";

type Saving = {
  key: string;
  operationId: string;
  content: string;
  knownNoteIds: ReadonlySet<string>;
  from: DOMRect;
  onPasted?: () => void;
};

/** 補助の空の付箋に書いた文と、それをマイ付箋にする口。 */
export type WritingAidDraft = {
  color?: NoteColor;
  value: string;
  onValueChange: (value: string) => void;
  /** 貼った付箋の保存を待っている間。文は消さず、書き換えさせない。 */
  saving: boolean;
  canPaste: boolean;
  paste: (from: DOMRect, onPasted?: () => void) => void;
};

/**
 * 補助で書いた文を、書くステップ（key）ごとに持つ。盤面が持つので、場面を選び直しても、
 * 面を閉じても、書く欄が畳まれても、ステップが進んで戻っても消えない。
 * 付箋は、いつもの「付箋を書く」と同じ経路（onAdd）で作る。保存できたと分かるまで文を消さない。
 */
export function useWritingAidDraft({
  draftKey,
  color,
  disabled,
  notes,
  pending,
  receipt,
  onAdd,
}: {
  draftKey: string;
  color?: NoteColor;
  disabled: boolean;
  /** 本人のマイ付箋。 */
  notes: readonly { id: string; content: string }[];
  pending: boolean;
  receipt?: { operationId: string; noteId: string };
  onAdd: (content: string) => string | null;
}): WritingAidDraft {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<Saving | null>(null);
  const value = drafts[draftKey] ?? "";

  const receivedNoteId =
    saving && receipt?.operationId === saving.operationId
      ? receipt.noteId
      : null;
  const settled = saving !== null && (receivedNoteId !== null || !pending);
  const settle = useEffectEvent(() => {
    if (!saving) return;
    setSaving(null);
    // 返事だけ届かなかったときは、つなぎ直した後の一覧に付箋がある。二重に貼らせない。
    const noteId =
      receivedNoteId ??
      notes.find(
        (note) =>
          !saving.knownNoteIds.has(note.id) &&
          note.content.trim() === saving.content,
      )?.id;
    if (!noteId) return;
    setDrafts((current) => ({ ...current, [saving.key]: "" }));
    saving.onPasted?.();
    flyNoteToList(noteId, saving.from);
  });
  useEffect(() => {
    if (settled) settle();
  }, [settled]);

  const canPaste = value.trim() !== "" && !disabled && !pending && !saving;
  return {
    color,
    value,
    onValueChange: (next) =>
      setDrafts((current) => ({ ...current, [draftKey]: next })),
    saving: saving !== null,
    canPaste,
    paste: (from, onPasted) => {
      if (!canPaste) return;
      const content = value.trim();
      const operationId = onAdd(content);
      if (!operationId) return;
      setSaving({
        key: draftKey,
        operationId,
        content,
        knownNoteIds: new Set(notes.map((note) => note.id)),
        from,
        onPasted,
      });
    },
  };
}
