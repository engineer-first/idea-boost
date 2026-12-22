import { useEffect, useRef } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { PersistentGroup, RenderGroup } from "@/contracts/grouping";
import {
  DECISION_STAMP_TEXT_SPACE,
  DEFAULT_DECIDED_NOTE_PLACEMENT,
  type DecidedNotePlacement,
  decidedNoteFootprint,
  groupNameLabelRect,
  type NamedGroupFrame,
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
  /** 決めた付箋の入っているグループの枠。名前も一緒に見せる。 */
  group?: NamedGroupFrame;
  onRevealBounds?: (
    bounds: CanvasBounds,
    margin?: number,
    surroundings?: CanvasBounds,
  ) => void;
};

/**
 * 決めた付箋の入っているグループの、名前のある枠。離れて置いた付箋は同じグループでも別の枠になるので、
 * 付箋を囲む枠を選ぶ（囲む枠が重なっていたら小さいほう）。
 */
export function decidedGroupFrame(
  noteId: string | undefined,
  notes: readonly Pick<Note, "id" | "x" | "y">[],
  groups: readonly PersistentGroup[],
  frames: readonly RenderGroup[],
): RenderGroup | undefined {
  const note = notes.find(({ id }) => id === noteId);
  const groupId = groups.find(({ noteIds }) =>
    noteIds.some((id) => id === noteId),
  )?.id;
  if (!note || !groupId) return undefined;
  return frames
    .filter(
      (frame) =>
        frame.persistentGroupId === groupId &&
        frame.name !== "" &&
        note.x >= frame.x &&
        note.x <= frame.x + frame.width &&
        note.y >= frame.y &&
        note.y <= frame.y + frame.height,
    )
    .sort((a, b) => a.width * a.height - b.width * b.height)[0];
}

/**
 * 同じステップの間に決定が届いたら、広がった付箋とはんこ・グループの名前が全部見える所まで盤面を寄せる。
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
    const { notes, origin, maxHeight, placement, group, onRevealBounds } =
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
      group && groupNameLabelRect(group),
    );
  }, [enabled, phaseKey, decidedNoteId]);
}
