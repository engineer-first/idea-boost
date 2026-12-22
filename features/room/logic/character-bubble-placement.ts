type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

export type CharacterBubblePlacement = {
  left: number;
  top: number;
  maxWidth: number;
};

const GAP_ABOVE_PX = 4;
const GAP_SIDE_PX = 8;
const SCREEN_EDGE_PX = 12;
/** 折り返しても 2 行ほどに収まる幅。これより狭いと縦に伸びて、かえって下の物に届く。 */
const MIN_WIDTH_PX = 176;

/**
 * ひらめのすぐ下、ステップの帯の左に吹き出しを置く。帯の下まで下げると、マイ付箋の見出しや
 * マップの上端に重なるため。左の決定事項と帯の間に置けないときは null（今までの位置のまま）。
 * left と top はひらめの左上からの距離。
 */
export function placeBubbleBesideStepBar({
  character,
  stepBar,
  bubble,
  leftSurfaces,
}: {
  character: Box;
  stepBar: Box;
  /** 折り返さないときの吹き出しの大きさ。 */
  bubble: { width: number; height: number };
  /** 左の列に出ている物（決定事項・考えるヒント）。 */
  leftSurfaces: readonly Box[];
}): CharacterBubblePlacement | null {
  const top = character.bottom + GAP_ABOVE_PX;
  // 帯が左にある、または下の段へ回っているときは、帯の左には置けない。
  if (stepBar.left <= character.left || stepBar.top >= character.bottom)
    return null;
  // 2 行に折り返しても届かない所にある物は避けない。
  const reach = top + bubble.height * 2;
  let minLeft = SCREEN_EDGE_PX;
  for (const surface of leftSurfaces) {
    if (surface.bottom <= top || surface.top >= reach) continue;
    if (surface.left >= stepBar.left) continue;
    minLeft = Math.max(minLeft, surface.right + GAP_SIDE_PX);
  }
  const maxRight = stepBar.left - GAP_SIDE_PX;
  const available = maxRight - minLeft;
  if (available < Math.min(bubble.width, MIN_WIDTH_PX)) return null;
  const width = Math.min(bubble.width, available);
  return {
    left:
      Math.floor(Math.min(character.left, maxRight - width)) - character.left,
    top: top - character.top,
    // 元の幅より広げない（英語は元の上限で折り返している）。端数で折り返さないよう 1px 足す。
    maxWidth: Math.floor(Math.min(available, bubble.width + 1)),
  };
}
