import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  openRoomWriting,
  saveRoomWriting,
} from "@/lib/room-client/room-writing-storage";

// 付箋を書く欄の、まだ付箋になっていない文。タブの中（sessionStorage）だけに残す。
const ComposerDraftSchema = z.object({
  // 課題の書きかけを、問いやアイデアの欄に出さない。
  phase: z.number(),
  text: z.string(),
  // 送ったが、付箋になったとまだ分からない文と、送った時にあった付箋。
  sending: z
    .object({ content: z.string(), knownNoteIds: z.array(z.string()) })
    .nullable(),
});
type ComposerDraft = z.infer<typeof ComposerDraftSchema>;
export type ComposerSavedNote = { id: string; content: string };

/** 送った文が付箋になったか。送る前からある、同じ文の付箋は数えない。 */
export function isComposerNoteSaved(
  sending: { content: string; knownNoteIds: readonly string[] },
  ownNotes: readonly ComposerSavedNote[],
): boolean {
  return ownNotes.some(
    ({ id, content }) =>
      !sending.knownNoteIds.includes(id) &&
      content.trim() === sending.content.trim(),
  );
}

/** 欄に戻す文。付箋になっていた文は除く。違うフェーズの分・読めない記録は消して空にする。 */
function takeComposerDraft(
  key: string,
  phase: number,
  ownNotes: readonly ComposerSavedNote[],
): string {
  openRoomWriting(key);
  try {
    const raw = sessionStorage.getItem(key);
    if (raw === null) return "";
    sessionStorage.removeItem(key);
    const parsed = ComposerDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.phase !== phase) return "";
    const { sending, text } = parsed.data;
    const saved = sending === null || isComposerNoteSaved(sending, ownNotes);
    return [saved ? "" : sending.content, text].filter(Boolean).join("\n");
  } catch {
    return "";
  }
}

/**
 * 書く欄の書きかけを draftKey でタブの中に残し、再読み込みの後、書けるようになった時に 1 度だけ戻す。
 * draftKey が無ければ何もしない。
 */
export function useComposerDraft({
  draftKey,
  phase,
  ready,
  ownNotes,
  getDraft,
  onRestore,
}: {
  draftKey: string | undefined;
  phase: number | undefined;
  /** ルームの状態が届き、書けるようになったか。 */
  ready: boolean;
  /** 本人の付箋。共有した物も含める。 */
  ownNotes: readonly ComposerSavedNote[];
  getDraft: () => Omit<ComposerDraft, "phase">;
  onRestore: (text: string) => void;
}): void {
  const [restoredKey, setRestoredKey] = useState<string | null>(null);
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;
  useLayoutEffect(() => {
    if (!draftKey || phase === undefined || !ready || restoredKey === draftKey)
      return;
    const text = takeComposerDraft(draftKey, phase, ownNotes);
    setRestoredKey(draftKey);
    if (text) onRestoreRef.current(text);
  }, [draftKey, phase, ready, restoredKey, ownNotes]);

  // 描くたびに見て、変わった時だけ書く。
  const savedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!draftKey || phase === undefined || restoredKey !== draftKey) return;
    const draft = { phase, ...getDraft() };
    const value =
      draft.text === "" && draft.sending === null
        ? null
        : JSON.stringify(draft);
    if (savedRef.current === value) return;
    savedRef.current = value;
    try {
      saveRoomWriting(draftKey, value);
    } catch {
      /* 保存できない環境でも、書くことは止めない。 */
    }
  });
}
