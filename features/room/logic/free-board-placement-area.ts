import { CANVAS_COORDINATE_LIMIT } from "@/contracts/board";
import type { FreeBoardPlacementArea } from "@/contracts/free-board-placement";
import { FREE_BOARD_PLACEMENT_AREA_MAX_SIZE } from "@/contracts/room-protocol";
import {
  type CanvasCamera,
  type CanvasFitInsets,
  screenToWorld,
} from "./canvas-camera";

// フリーボードで書いた人の画面に見えている所を、板の座標で返す。書く欄・道具・見出しの
// 下は除く。サーバーはこの中の空いた所に付箋を置くので、書いた付箋が画面の外や
// 書く欄の下に出ない。測れないとき（まだ描かれていない・狭すぎる）は null。
export function freeBoardPlacementArea({
  size,
  insets,
  camera,
}: {
  size: { width: number; height: number };
  insets: CanvasFitInsets;
  camera: CanvasCamera;
}): FreeBoardPlacementArea | null {
  const screenWidth = size.width - insets.left - insets.right;
  const screenHeight = size.height - insets.top - insets.bottom;
  if (screenWidth <= 0 || screenHeight <= 0 || camera.zoom <= 0) return null;
  const topLeft = screenToWorld({ x: insets.left, y: insets.top }, camera);
  const fullWidth = screenWidth / camera.zoom;
  const fullHeight = screenHeight / camera.zoom;
  // とても引いた画面では中央を上限の大きさに切る（境界の上限に合わせる）。
  const width = Math.min(fullWidth, FREE_BOARD_PLACEMENT_AREA_MAX_SIZE);
  const height = Math.min(fullHeight, FREE_BOARD_PLACEMENT_AREA_MAX_SIZE);
  const clamp = (value: number) =>
    Math.min(
      CANVAS_COORDINATE_LIMIT,
      Math.max(-CANVAS_COORDINATE_LIMIT, value),
    );
  return {
    x: clamp(topLeft.x + (fullWidth - width) / 2),
    y: clamp(topLeft.y + (fullHeight - height) / 2),
    width,
    height,
  };
}
