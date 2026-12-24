import {
  GRAPH_CONTEXT_ITEMS_MAX,
  GRAPH_CONTEXT_TEXT_MAX,
  GRAPH_PARENTS_MAX,
  GRAPH_ROOT_ID,
  type GraphAnchor,
  GraphAnchorSchema,
  type GraphCard,
  type GraphContextItem,
} from "@/contracts/outcome-graph";
import {
  GRAPH_CARD_HEIGHT,
  GRAPH_CARD_WIDTH,
  GRAPH_STEP_Y,
} from "./outcome-graph-layout";

/**
 * 続きのキャンバスで選べる物の鍵。盤面の要素の data-board-pick に入れ、範囲選択で拾う。
 * 付箋 note:<id>、貼った画面 image:<id>、AI のカード graph:<id>、PRD の札 prd、
 * まとめマップ outcome:map、次に試すこと outcome:nextSteps、成果の台紙の決定カード decision:<フェーズ>。
 */
export type BoardPickKey = string;
export type BoardPickKind =
  "note" | "image" | "graph" | "prd" | "outcomeMap" | "nextSteps" | "decision";

export const PRD_PICK_KEY = "prd";
export const OUTCOME_MAP_PICK_KEY = "outcome:map";
export const NEXT_STEPS_PICK_KEY = "outcome:nextSteps";
/** 選んだ決定カードのうち、アイデアの鍵。 */
export const IDEA_ANCHOR: GraphAnchor = "decision:3";
/** アイデアを選んで AI に頼んだカードか。返事が触れる画面案になる（ADR 0075）。 */
export function isIdeaAsk(card: Pick<GraphCard, "kind" | "anchors">): boolean {
  return card.kind === "prompt" && (card.anchors ?? []).includes(IDEA_ANCHOR);
}
/** 成果の台紙の決定カード（課題 1・問い 2・アイデア 3）の鍵。 */
export type DecisionPickKey = `decision:${1 | 2 | 3}`;
export function decisionPickKey(phase: 1 | 2 | 3): DecisionPickKey {
  return `decision:${phase}`;
}

type Rect = { x: number; y: number; width: number; height: number };

/** 鍵から種類と id を読む。知らない鍵は null。 */
export function boardPickKind(
  key: BoardPickKey,
): { kind: BoardPickKind; id: string } | null {
  if (key === PRD_PICK_KEY) return { kind: "prd", id: key };
  if (key === OUTCOME_MAP_PICK_KEY) return { kind: "outcomeMap", id: key };
  if (key === NEXT_STEPS_PICK_KEY) return { kind: "nextSteps", id: key };
  const [prefix, ...rest] = key.split(":");
  const id = rest.join(":");
  if (!id) return null;
  if (prefix === "note" || prefix === "image" || prefix === "graph")
    return { kind: prefix, id };
  if (prefix === "decision" && (id === "1" || id === "2" || id === "3"))
    return { kind: "decision", id };
  return null;
}

/** 頼む欄に並べる札。max を超えたら残りを数でまとめる（1 つだけ余るなら、まとめずに出す）。 */
export function visibleAskChips<T>(
  chips: readonly T[],
  max: number,
): { shown: T[]; rest: number } {
  if (chips.length <= max + 1) return { shown: [...chips], rest: 0 };
  return { shown: chips.slice(0, max), rest: chips.length - max };
}

/** 選んだ AI のカードのうち、親にするもの。入りきらないものは文脈として添える。何も無ければ根から続ける。 */
export function askParents(graphIds: readonly string[]): {
  parents: string[];
  extra: string[];
} {
  if (graphIds.length === 0) return { parents: [GRAPH_ROOT_ID], extra: [] };
  return {
    parents: graphIds.slice(0, GRAPH_PARENTS_MAX),
    extra: graphIds.slice(GRAPH_PARENTS_MAX),
  };
}

/** 頼んだカードへの線を出す元。選んだ物の鍵のうち、カード以外で盤面に残る物を数の上限まで使う。 */
export function askAnchors(keys: readonly BoardPickKey[]): GraphAnchor[] {
  return keys
    .filter((key) => GraphAnchorSchema.safeParse(key).success)
    .slice(0, GRAPH_CONTEXT_ITEMS_MAX);
}

/** 添える物を、数と文の合計の上限に収める。はみ出す分は後ろの物から切り、切ったことを「…」で示す。 */
export function askContext(
  items: readonly GraphContextItem[],
): GraphContextItem[] {
  let left = GRAPH_CONTEXT_TEXT_MAX;
  return items.slice(0, GRAPH_CONTEXT_ITEMS_MAX).map((item) => {
    if (item.text.length <= left) {
      left -= item.text.length;
      return item;
    }
    const text = left > 0 ? `${item.text.slice(0, left - 1)}…` : "";
    left = 0;
    return { ...item, text };
  });
}

// 頼んだカードを、選んだ物の右端からどれだけ離して置くか（板の座標）。
const ASK_CARD_GAP = 80;

/** 頼んだカードの置き場所。選んだ物の右に、いちばん上にそろえて置き、ほかの物と重なれば下へずらす。 */
export function placeAskCard(
  sources: readonly Rect[],
  obstacles: readonly Rect[],
  height: number = GRAPH_CARD_HEIGHT,
): { x: number; y: number } {
  const x =
    sources.length === 0
      ? 0
      : Math.max(...sources.map((box) => box.x + box.width)) + ASK_CARD_GAP;
  const top =
    sources.length === 0 ? 0 : Math.min(...sources.map((box) => box.y));
  const overlaps = (y: number) =>
    obstacles.some(
      (box) =>
        box.x < x + GRAPH_CARD_WIDTH &&
        x < box.x + box.width &&
        box.y < y + height &&
        y < box.y + box.height,
    );
  let y = Math.round(top);
  for (let tries = 0; overlaps(y) && tries < 100; tries += 1) y += GRAPH_STEP_Y;
  return { x: Math.round(x), y };
}
