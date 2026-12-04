// 縦の道具の列のアイコンは、枠の寸法ではなく目で見た大きさをそろえる（2026-12-04 のオーナーの指摘）。
// 手のひらは線が多く絵が枠いっぱいに広がるので小さく、元に戻す・やり直すは線が少なく細いので大きくする。
// 大きさは transform と別の scale で変え、押す前の持ち上がる動き（tool-motion）と重ねる。
export const TOOL_ICON_SCALE = {
  select: 1,
  hand: 0.86,
  history: 1.25,
} as const;
