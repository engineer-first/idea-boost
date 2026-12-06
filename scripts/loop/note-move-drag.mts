export type Rect = { x: number; y: number; width: number; height: number };

// 2軸マップの付箋はマップの外へ出られず、端で止まる（画面も保存も端の位置にそろう）。
// 端の近くの付箋を外向きに動かすと「離した位置と違う」と誤って数えるので、
// 付箋の中心からマップの中央へ向かう向きに、指定した大きさだけ動かす。
export function dragTowardCenter(
  note: Rect,
  plane: Rect | null,
  step: { dx: number; dy: number },
): { dx: number; dy: number } {
  if (!plane) return step;
  const toward = (from: number, to: number, size: number) =>
    to >= from ? Math.abs(size) : -Math.abs(size);
  return {
    dx: toward(note.x + note.width / 2, plane.x + plane.width / 2, step.dx),
    dy: toward(note.y + note.height / 2, plane.y + plane.height / 2, step.dy),
  };
}
