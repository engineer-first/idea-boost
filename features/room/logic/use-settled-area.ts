import { useState } from "react";
import type { CanvasCamera } from "./canvas-camera";
import type { ScreenArea } from "./screen-area";

/**
 * 盤面の見えている範囲を、カメラが止まるたびに測り直して返す。
 * 上の帯や下の欄の大きさを測るのは重いので、動かしている途中（live のカメラ）では測らない。
 */
export function useSettledArea(
  camera: CanvasCamera,
  getArea: () => ScreenArea | null,
): ScreenArea | null {
  const [measured, setMeasured] = useState<{
    camera: CanvasCamera;
    area: ScreenArea | null;
  } | null>(null);
  if (measured?.camera !== camera) {
    const area = getArea();
    setMeasured({ camera, area });
    return area;
  }
  return measured.area;
}
