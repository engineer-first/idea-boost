import {
  Circle,
  MoveUpRight,
  Slash,
  Square,
  Triangle,
  Type,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { BoardShapeKind, BoardTextSize } from "@/contracts/board-shape";

// 形の絵は枠いっぱいに広がる度合いが違うので、目で見た大きさをそろえる（tool-icon-scale と同じ考え方）。
// 丸は枠いっぱいに描かれて大きく見えるので小さく、斜めの線・矢印は細く小さく見えるので大きくする。
const SHAPE_ICON_SCALE: Record<BoardShapeKind, number> = {
  rect: 0.92,
  ellipse: 0.9,
  triangle: 1,
  line: 1.05,
  arrow: 1.05,
  text: 1,
};

/** 図形・線・矢印・文字の絵。道具の列・下の帯で同じ絵を使う。 */
export function BoardShapeIcon({
  kind,
  style,
}: {
  kind: BoardShapeKind;
  style?: CSSProperties;
}) {
  const props = {
    "aria-hidden": true,
    style: { scale: SHAPE_ICON_SCALE[kind], ...style },
  } as const;
  switch (kind) {
    case "rect":
      return <Square {...props} />;
    case "ellipse":
      return <Circle {...props} />;
    case "triangle":
      return <Triangle {...props} />;
    case "line":
      return <Slash {...props} />;
    case "arrow":
      return <MoveUpRight {...props} />;
    case "text":
      return <Type {...props} />;
  }
}

/** 「うすく塗る」の絵。隣の四角の絵と同じ大きさに見えるよう、同じだけ縮める。 */
export function BoardFillIcon() {
  return (
    <Square
      aria-hidden="true"
      fill="currentColor"
      fillOpacity={0.25}
      style={{ scale: SHAPE_ICON_SCALE.rect }}
    />
  );
}

/** 字の大きさの見本の「A」の大きさ（px）。下の帯と選んだ物の列で同じにする。 */
export const TEXT_SIZE_SAMPLE_PX: Record<BoardTextSize, number> = {
  s: 12,
  m: 16,
  l: 22,
};
