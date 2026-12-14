import { getNoteHeight, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import {
  CONTINUATION_HEADROOM_HEIGHT,
  type RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { CanvasFitArea } from "./use-canvas-camera";

const NO_AREAS: readonly CanvasFitArea[] = [];

/** 成果から続けたルームで、最初の表示と全体表示に入れる範囲（札と、その上に空けた帯）。 */
export function continuationFitAreas(
  continuation: RoomContinuation | null | undefined,
): readonly CanvasFitArea[] {
  const cards = continuation?.cards ?? [];
  const first = cards[0];
  if (!first) return NO_AREAS;
  return [
    {
      x: first.x,
      y: first.y - CONTINUATION_HEADROOM_HEIGHT,
      height: CONTINUATION_HEADROOM_HEIGHT,
    },
    ...cards.map((card) => ({
      x: card.x,
      y: card.y,
      height: getNoteHeight(card.content, NOTE_DEFAULT_FONT_SIZE),
    })),
  ];
}
