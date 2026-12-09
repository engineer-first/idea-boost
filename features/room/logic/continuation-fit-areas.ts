import { getNoteHeight, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import {
  CONTINUATION_BACK_LINK_HEIGHT,
  type RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { CanvasFitArea } from "./use-canvas-camera";

// 「成果の画面へ」の戻る道は、札の列の真上に置く。
export const CONTINUATION_BACK_LINK_OFFSET = CONTINUATION_BACK_LINK_HEIGHT;
const NO_AREAS: readonly CanvasFitArea[] = [];

/** 成果から続けたルームで、最初の表示と全体表示に入れる範囲（札と戻る道）。 */
export function continuationFitAreas(
  continuation: RoomContinuation | null | undefined,
): readonly CanvasFitArea[] {
  const cards = continuation?.cards ?? [];
  const first = cards[0];
  if (!first) return NO_AREAS;
  return [
    {
      x: first.x,
      y: first.y - CONTINUATION_BACK_LINK_OFFSET,
      height: CONTINUATION_BACK_LINK_OFFSET,
    },
    ...cards.map((card) => ({
      x: card.x,
      y: card.y,
      height: getNoteHeight(card.content, NOTE_DEFAULT_FONT_SIZE),
    })),
  ];
}
