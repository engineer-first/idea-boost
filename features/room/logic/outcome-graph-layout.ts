import { GRAPH_ROOT_ID, type GraphCard } from "@/contracts/outcome-graph";

/** キャンバスの上のカードの大きさ。重ならない位置を決めるのに使う（見た目の幅と同じ）。 */
export const GRAPH_CARD_WIDTH = 280;
export const GRAPH_CARD_HEIGHT = 200;
/** 触れる画面案（ADR 0074）のカードの高さの見込み。ほかの物がよける大きさに使う。 */
export const TOUCH_CARD_HEIGHT = 480;
/** 親から子へ、右へ進める間隔。 */
export const GRAPH_STEP_X = GRAPH_CARD_WIDTH + 80;
export const GRAPH_STEP_Y = GRAPH_CARD_HEIGHT + 40;
/** 根（決めた内容）の位置。サーバーには保存せず、いつも左端に置く。 */
export const GRAPH_ROOT_POSITION = { x: 0, y: 0 } as const;

/** 選んだカードから根までの祖先と、選んだカード自身。AI に渡す経路の線を見分けるのに使う。 */
export function pathOf(
  cards: readonly GraphCard[],
  selected: readonly string[],
): Set<string> {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const path = new Set<string>();
  const queue = [...selected];
  while (queue.length > 0) {
    const id = queue.pop();
    if (!id || path.has(id)) continue;
    if (id === GRAPH_ROOT_ID) {
      path.add(id);
      continue;
    }
    const card = byId.get(id);
    if (!card) continue;
    path.add(id);
    queue.push(...card.parents);
  }
  return path;
}

/**
 * その先に続きを書けるか。根・文脈・取り込んだ画面・回答の入った指示からは書け、
 * 回答待ちの指示からは書けない（経路が欠けるため）。
 */
export function canContinueFrom(
  id: string,
  byId: ReadonlyMap<string, GraphCard>,
): boolean {
  if (id === GRAPH_ROOT_ID) return true;
  const card = byId.get(id);
  if (!card) return false;
  return card.kind !== "prompt" || card.answer !== null;
}

function positionOf(id: string, byId: ReadonlyMap<string, GraphCard>) {
  if (id === GRAPH_ROOT_ID) return GRAPH_ROOT_POSITION;
  const card = byId.get(id);
  return card ? { x: card.x, y: card.y } : GRAPH_ROOT_POSITION;
}

/** 新しいカードを置く位置。いちばん右の親のさらに右に置き、ほかのカードと重なれば下へずらす。 */
export function placeChild(
  cards: readonly GraphCard[],
  parents: readonly string[],
): { x: number; y: number } {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const positions = parents.map((id) => positionOf(id, byId));
  const x = Math.max(...positions.map((position) => position.x)) + GRAPH_STEP_X;
  const top =
    positions.reduce((sum, position) => sum + position.y, 0) /
    Math.max(positions.length, 1);
  const overlaps = (y: number) =>
    cards.some(
      (card) =>
        Math.abs(card.x - x) < GRAPH_CARD_WIDTH &&
        Math.abs(card.y - y) < GRAPH_CARD_HEIGHT,
    );
  let y = Math.round(top);
  while (overlaps(y)) y += GRAPH_STEP_Y;
  return { x, y };
}
