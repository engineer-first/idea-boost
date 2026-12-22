// 持った行・部品が枠の端に来たときに、枠を送るかと送る速さを決める。
// 部品の帯が枠の下に留まっているときは、帯のすぐ上から送り始める。帯の真ん中は「外す」所なので、
// そこへまっすぐ運んだときは送らず、送りながら帯へ入ったときだけ送り続ける。

// 端からこの距離に入ったら送る。
const EDGE = 40;
// 帯の上下の端の、この幅は「外す」所にせず、枠の端として送る。
const BAND_EDGE = 12;
const MIN_RATE = 0.2;

type Span = { top: number; bottom: number };

export type FlowDragEdgeInput = {
  y: number;
  // 送れる枠の、見えている上下の端。
  frame: Span;
  // 枠の中を送って見せたい範囲（流れの一覧）。
  content: Span;
  // 枠の下に留まっている部品の帯。留まっていなければ null。
  band: Span | null;
  // 送りながら帯へ入ってきたか。
  carried: boolean;
};

export type FlowDragEdge = {
  // 送る向きと速さ（-1〜1）。0 なら送らない。
  rate: number;
  // 見せたい範囲の端が見えるまでの残り（px）。行き過ぎないよう、これ以上は送らない。
  room: number;
};

const STILL: FlowDragEdge = { rate: 0, room: 0 };

export function flowDragEdgeOf({
  y,
  frame,
  content,
  band,
  carried,
}: FlowDragEdgeInput): FlowDragEdge {
  const rate = (depth: number) => Math.min(1, Math.max(MIN_RATE, depth / EDGE));
  if (content.top < frame.top && y < frame.top + EDGE)
    return {
      rate: -rate(frame.top + EDGE - y),
      room: frame.top - content.top,
    };
  const bottom = band ? Math.min(band.top, frame.bottom) : frame.bottom;
  if (content.bottom <= bottom + 1 || y <= bottom - EDGE) return STILL;
  const onRemove =
    band !== null && y >= band.top + BAND_EDGE && y <= band.bottom - BAND_EDGE;
  if (onRemove && !carried) return STILL;
  return { rate: rate(y - (bottom - EDGE)), room: content.bottom - bottom };
}
