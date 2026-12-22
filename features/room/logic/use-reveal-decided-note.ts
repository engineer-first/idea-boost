import { useEffect, useRef } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import {
  DECISION_STAMP_TEXT_SPACE,
  DEFAULT_DECIDED_NOTE_PLACEMENT,
  type DecidedNotePlacement,
  decidedNoteFootprint,
  type Note,
} from "@/features/notes";
import type { CanvasBounds } from "./canvas-camera";

// 決めた付箋・はんこと、上のステップの帯・画面の端との間（画面の px）。
const DECIDED_NOTE_MARGIN = 8;

type RevealDecidedNoteOptions = {
  enabled: boolean;
  phaseKey: string;
  decidedNoteId: string | null;
  /** 描いている位置の付箋。origin があれば、そこからの位置。 */
  notes: readonly Pick<Note, "id" | "x" | "y" | "content" | "fontSize">[];
  origin?: { x: number; y: number };
  maxHeight?: number;
  placement?: DecidedNotePlacement;
  onRevealBounds?: (bounds: CanvasBounds, margin?: number) => void;
};

/**
 * 同じステップの間に決定が届いたら、広がった付箋とはんこが全部見える所まで盤面を寄せる。
 * 見えていれば動かさない。入った時点で決まっていた付箋には寄らない。
 */
export function useRevealDecidedNote(options: RevealDecidedNoteOptions): void {
  const { enabled, phaseKey, decidedNoteId } = options;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const seenRef = useRef({ phaseKey, decidedNoteId });
  useEffect(() => {
    const seen = seenRef.current;
    seenRef.current = { phaseKey, decidedNoteId };
    if (
      !enabled ||
      decidedNoteId === null ||
      seen.phaseKey !== phaseKey ||
      seen.decidedNoteId === decidedNoteId
    )
      return;
    const { notes, origin, maxHeight, placement, onRevealBounds } =
      optionsRef.current;
    const note = notes.find(({ id }) => id === decidedNoteId);
    if (!note) return;
    const height = getNoteHeight(note.content, note.fontSize, {
      extraRightSpace: DECISION_STAMP_TEXT_SPACE,
    });
    const [paper, stamp] = decidedNoteFootprint(
      {
        x: (origin?.x ?? 0) + note.x,
        y: (origin?.y ?? 0) + note.y,
        width: NOTE_WIDTH,
        height: Math.min(height, maxHeight ?? height),
      },
      placement ?? DEFAULT_DECIDED_NOTE_PLACEMENT,
    );
    const x = Math.min(paper.x, stamp.x);
    const y = Math.min(paper.y, stamp.y);
    onRevealBounds?.(
      {
        x,
        y,
        width: Math.max(paper.x + paper.width, stamp.x + stamp.width) - x,
        height: Math.max(paper.y + paper.height, stamp.y + stamp.height) - y,
      },
      DECIDED_NOTE_MARGIN,
    );
  }, [enabled, phaseKey, decidedNoteId]);
}
