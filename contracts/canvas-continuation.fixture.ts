import type { ContinuationCard, RoomContinuation } from "./canvas-continuation";

// サーバー（workers/room/canvas-continuation.ts の placeContinuationCards）が置く位置に合わせる。
const CARD_X = 152;
const CARD_PITCH_Y = 174;

export function buildContinuationCards(
  contents: readonly string[] = [
    "準備がいつも直前になる",
    "どうすれば前の日のうちに準備を始められるか",
    "前日の夕方に持ち物を知らせる",
  ],
): ContinuationCard[] {
  const phases = contents.length === 1 ? [3] : [1, 2, 3];
  return contents.map((content, i) => ({
    phase: phases[i] as ContinuationCard["phase"],
    content,
    x: CARD_X,
    y: 300 + i * CARD_PITCH_Y,
  }));
}

export function buildRoomContinuation(
  overrides: Partial<RoomContinuation> = {},
): RoomContinuation {
  return {
    originRoomId: "44444444-4444-4444-8444-444444444444",
    cards: buildContinuationCards(),
    ...overrides,
  };
}
