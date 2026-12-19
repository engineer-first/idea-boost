import { useCallback, useEffect, useMemo, useState } from "react";
import type { ProtocolNote } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import type { GatherNote } from "./decided-card-motion";

type UseDecidedCardOptions = {
  /** この画面を開いている間に完了した。入り直した人には出さない。 */
  completedHere: boolean;
  decidedNoteId: string | null;
  notes: readonly Pick<
    ProtocolNote,
    "id" | "content" | "color" | "visibility"
  >[];
};

/** 決まったアイデアのカードに載せる中身。見終わるまで card を返す。 */
export function useDecidedCard({
  completedHere,
  decidedNoteId,
  notes,
}: UseDecidedCardOptions): {
  card: { idea: string; notes: readonly GatherNote[] } | null;
  finish: () => void;
} {
  const [seen, setSeen] = useState(false);
  const active = completedHere && !seen && decidedNoteId !== null;
  const card = useMemo(() => {
    if (!active) return null;
    const idea = notes.find((note) => note.id === decidedNoteId)?.content;
    if (idea === undefined || idea.trim() === "") return null;
    return {
      idea,
      notes: notes
        .filter((note) => note.visibility === "shared")
        .map((note) => ({
          id: note.id,
          color: NOTE_COLOR_STYLES[note.color].backgroundColor,
          decided: note.id === decidedNoteId,
        })),
    };
  }, [active, decidedNoteId, notes]);
  // 途中で出せなくなったカード（決めた付箋が無い完了など）を、後から出し直さない。
  const missed = active && card === null;
  useEffect(() => {
    if (missed) setSeen(true);
  }, [missed]);
  return { card, finish: useCallback(() => setSeen(true), []) };
}
