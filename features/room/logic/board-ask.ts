import {
  GRAPH_CONTEXT_ITEMS_MAX,
  GRAPH_CONTEXT_TEXT_MAX,
  GRAPH_PARENTS_MAX,
  GRAPH_ROOT_ID,
  type GraphAnchor,
  GraphAnchorSchema,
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
/** 成果の台紙の決定カード（課題 1・問い 2・アイデア 3）の鍵。 */
export type DecisionPickKey = `decision:${1 | 2 | 3}`;
export function decisionPickKey(phase: 1 | 2 | 3): DecisionPickKey {
  return `decision:${phase}`;
}

type Rect = { x: number; y: number; width: number; height: number };
type Camera = { x: number; y: number; zoom: number };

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
        box.y < y + GRAPH_CARD_HEIGHT &&
        y < box.y + box.height,
    );
  let y = Math.round(top);
  for (let tries = 0; overlaps(y) && tries < 100; tries += 1) y += GRAPH_STEP_Y;
  return { x: Math.round(x), y };
}

// 欄を選んだ物から離す間と、画面の端からの余白（画面の px）。
const PANEL_OFFSET = 8;
const PANEL_EDGE = 8;

/**
 * 頼む欄を出す所（画面の px）。選んだ物の下に出し、下に入らず上に入るなら上に出す。
 * どちらにも入らなければ、画面の下の端に収める。
 * 付箋の操作の列が同じ側にあれば、その分（reserve）を空ける。above の top は欄の下端。
 */
export function askPanelAnchor(
  boxes: readonly Rect[],
  camera: Camera,
  {
    panelHeight,
    panelWidth = 0,
    viewportHeight,
    reserveAbove = 0,
    reserveBelow = 0,
    minTop = 0,
    minLeft = 0,
    maxRight = Number.POSITIVE_INFINITY,
    avoid = [],
  }: {
    panelHeight: number;
    /** 欄の幅。右の端（maxRight）と避ける物（avoid）を見るのに使う。 */
    panelWidth?: number;
    viewportHeight: number;
    reserveAbove?: number;
    reserveBelow?: number;
    /** 欄の上端をこれより上に出さない（上の見出しの帯に欄の右上のボタンが隠れないように）。 */
    minTop?: number;
    /** 欄の左端をこれより左に出さない（左の道具の列に潜らないように）。 */
    minLeft?: number;
    /** 欄の右端をこれより右に出さない（右の欄の下に潜らないように）。 */
    maxRight?: number;
    /** 欄と横に重なるなら、その上に収める物（右下の地図）。 */
    avoid?: readonly { left: number; top: number; right: number }[];
  },
): { left: number; top: number; placement: "above" | "below" } {
  const wanted = Math.max(
    PANEL_EDGE,
    camera.x + Math.min(...boxes.map((box) => box.x)) * camera.zoom,
  );
  const top = camera.y + Math.min(...boxes.map((box) => box.y)) * camera.zoom;
  const bottom =
    camera.y +
    Math.max(...boxes.map((box) => box.y + box.height)) * camera.zoom;
  const below =
    bottom +
    PANEL_OFFSET +
    (reserveBelow > 0 ? reserveBelow + PANEL_OFFSET : 0);
  const above =
    top - PANEL_OFFSET - (reserveAbove > 0 ? reserveAbove + PANEL_OFFSET : 0);
  const clampLeft = (x: number) =>
    Math.max(minLeft, Math.min(x, maxRight - panelWidth));
  // 欄と横に重なる物があれば、その上までを欄を置ける高さにする。
  const heightAt = (x: number) =>
    avoid.reduce(
      (limit, item) =>
        item.left < x + panelWidth && x < item.right
          ? Math.min(limit, item.top - PANEL_EDGE)
          : limit,
      viewportHeight,
    );
  const fits = (x: number) => {
    const height = heightAt(x);
    if (below + panelHeight <= height)
      return { left: x, top: below, placement: "below" as const };
    // 上に出すときも、欄の下端が横に重なる地図にかかるなら出さない。
    if (above - panelHeight >= minTop && above <= height)
      return { left: x, top: above, placement: "above" as const };
    return null;
  };
  const left = clampLeft(wanted);
  const placed = fits(left);
  if (placed) return placed;
  // 避ける物（地図）のせいで入らなければ、その左へずらして試す。
  for (const item of avoid) {
    const shifted = item.left - PANEL_EDGE - panelWidth;
    if (shifted < left && shifted >= minLeft) {
      const moved = fits(shifted);
      if (moved) return moved;
    }
  }
  // 縦に長い物で上にも下にも入らなければ、隠さないよう横（左、次に右）に並べる。
  const boxLeft =
    camera.x + Math.min(...boxes.map((box) => box.x)) * camera.zoom;
  const boxRight =
    camera.x + Math.max(...boxes.map((box) => box.x + box.width)) * camera.zoom;
  for (const x of [
    boxLeft - PANEL_OFFSET - panelWidth,
    boxRight + PANEL_OFFSET,
  ]) {
    if (panelWidth <= 0 || x < minLeft || x + panelWidth > maxRight) continue;
    const height = heightAt(x);
    const sideTop = Math.max(
      PANEL_EDGE,
      minTop,
      Math.min(top, height - panelHeight - PANEL_EDGE),
    );
    if (sideTop + panelHeight <= height)
      return { left: x, top: sideTop, placement: "below" };
  }
  // どこにも入らなければ、画面の下の端に収める（選んだ物に少しかかっても、欄は隠さない）。
  return {
    left,
    top: Math.max(
      PANEL_EDGE,
      minTop,
      Math.min(below, heightAt(left) - panelHeight - PANEL_EDGE),
    ),
    placement: "below",
  };
}

type AskPanelOptions = Parameters<typeof askPanelAnchor>[2];

/**
 * 頼む吹き出しを出す所（画面の px）。頼んだカードを置く所（選んだ物の右、上をそろえる）に出し、
 * 送るとその場に札が置かれるようにする。右に入らなければ、今までの欄の置き方（下・上）に戻す。
 * この吹き出しから置いたカード（placed）が下に隠れるなら、カードのすぐ下、だめならカードの右へよける。
 */
export function askBubbleAnchor(
  boxes: readonly Rect[],
  camera: Camera,
  options: AskPanelOptions & {
    /** この吹き出しから置いたカードの枠（板の座標）。 */
    placed?: readonly Rect[];
  },
): { left: number; top: number; placement: "right" | "above" | "below" } {
  const {
    panelHeight,
    panelWidth = 0,
    viewportHeight,
    minTop = 0,
    maxRight = Number.POSITIVE_INFINITY,
    avoid = [],
    placed = [],
  } = options;
  // 選んだ物が無い（空いた区画の点から頼む）ときは、点の所（カードを置く所）に出す。
  if (boxes.every((box) => box.height <= 0))
    return askPanelAnchor(boxes, camera, options);
  const spot = placeAskCard(boxes, []);
  const left = camera.x + spot.x * camera.zoom;
  const top = Math.max(PANEL_EDGE, minTop, camera.y + spot.y * camera.zoom);
  const cards = placed.map((box) => ({
    left: camera.x + box.x * camera.zoom,
    top: camera.y + box.y * camera.zoom,
    right: camera.x + (box.x + box.width) * camera.zoom,
    bottom: camera.y + (box.y + box.height) * camera.zoom,
  }));
  const coversCard = (x: number, y: number) =>
    cards.some(
      (card) =>
        x < card.right &&
        card.left < x + panelWidth &&
        y < card.bottom &&
        card.top < y + panelHeight,
    );
  const fits = (x: number, y: number) =>
    x + panelWidth <= maxRight &&
    y + panelHeight <= viewportHeight &&
    !avoid.some(
      (item) =>
        item.left < x + panelWidth &&
        x < item.right &&
        item.top < y + panelHeight,
    ) &&
    !coversCard(x, y);
  const spots = [{ left, top }];
  if (coversCard(left, top)) {
    for (const bottom of cards.map((card) => card.bottom).sort((a, b) => a - b))
      if (bottom > top) spots.push({ left, top: bottom + PANEL_OFFSET });
    // カードの右では、地図と画面の下の端にかからない高さまで上げる。
    const beside = Math.max(...cards.map((card) => card.right)) + PANEL_OFFSET;
    const limit = avoid.reduce(
      (height, item) =>
        item.left < beside + panelWidth && beside < item.right
          ? Math.min(height, item.top)
          : height,
      viewportHeight,
    );
    spots.push({
      left: beside,
      top: Math.max(
        PANEL_EDGE,
        minTop,
        Math.min(top, limit - panelHeight - PANEL_EDGE),
      ),
    });
  }
  const spotFound = spots.find((item) => fits(item.left, item.top));
  if (spotFound) return { ...spotFound, placement: "right" };
  const panel = askPanelAnchor(boxes, camera, options);
  const panelTop =
    panel.placement === "above" ? panel.top - panelHeight : panel.top;
  return coversCard(panel.left, panelTop)
    ? askPanelAnchor([...boxes, ...placed], camera, options)
    : panel;
}

/**
 * 右の欄の左端（画面の px）。data-board-side-panel の外の箱は高さを持たないので、
 * 中で場所を取っている要素（幅と高さのある物）のいちばん左を測る。無ければ null。
 */
export function sidePanelLeft(container: Element): number | null {
  // 外から 1 段ずつ下り、場所を取っている要素が見つかった段で止める（中の全部は測らない）。
  let level = [...container.children];
  for (let depth = 0; depth < 4 && level.length > 0; depth += 1) {
    let left: number | null = null;
    for (const element of level) {
      const box = element.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      left = left === null ? box.left : Math.min(left, box.left);
    }
    if (left !== null) return left;
    level = level.flatMap((element) => [...element.children]);
  }
  return null;
}
