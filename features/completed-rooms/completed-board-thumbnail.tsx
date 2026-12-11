import { useMemo } from "react";
import { NOTE_WIDTH } from "@/contracts/board";
import type { CompletedBoard } from "@/contracts/completed-rooms";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { layoutCompletedBoard } from "./completed-board-layout";

/**
 * 帯に並べる場面の小さな絵。文字は描かず、付箋の色と置き場所、グループの枠、
 * 採用（緑の太い縁）と除外（薄く）で、決める前と後も見分けられるようにする。
 * 読み上げは帯のボタンの名前が担うので、絵は読み上げに出さない。
 */
export function CompletedBoardThumbnail({ board }: { board: CompletedBoard }) {
  const layout = useMemo(
    () => layoutCompletedBoard(board, { compact: false }),
    [board],
  );
  const { left, top, width, height } = layout.bounds;
  // 縮めても採用の縁が見えるよう、縁の太さを盤面の大きさに合わせる。
  const stroke = Math.max(width, height) / 40;
  return (
    <svg
      aria-hidden="true"
      viewBox={`${left} ${top} ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      className="size-full"
    >
      {layout.axes ? (
        <g className="stroke-border" strokeWidth={stroke / 2}>
          <line
            x1={layout.axes.yLabel.x}
            x2={layout.axes.yLabel.x}
            y1={layout.axes.lineTop}
            y2={layout.axes.lineBottom}
          />
          <line
            x1={layout.axes.lineLeft}
            x2={layout.axes.lineRight}
            y1={layout.axes.xLabel.y}
            y2={layout.axes.xLabel.y}
          />
        </g>
      ) : null}
      {layout.groups.map((group) => (
        <rect
          key={group.id}
          x={group.x}
          y={group.y}
          width={group.width}
          height={group.height}
          rx={stroke}
          className="fill-primary/5 stroke-primary/40"
          strokeWidth={stroke / 2}
        />
      ))}
      {layout.notes.map(({ note, x, y, height: noteHeight, adopted }) => (
        <rect
          key={note.id}
          data-adopted={adopted || undefined}
          x={x}
          y={y}
          width={NOTE_WIDTH}
          height={noteHeight}
          fill={NOTE_COLOR_STYLES[note.color].backgroundColor}
          opacity={note.excluded ? 0.55 : 1}
          className={adopted ? "stroke-state-decided" : "stroke-border"}
          strokeWidth={adopted ? stroke : stroke / 3}
          paintOrder="stroke"
        />
      ))}
    </svg>
  );
}
