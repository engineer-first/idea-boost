import { useEffectEvent, useLayoutEffect, useState } from "react";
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
  // 出した瞬間は、同時に出入りするほかの欄（検索の欄など）が前のまま残っている。置き換わってから測り直す。
  const measureAgain = useEffectEvent(() =>
    setMeasured({ camera, area: getArea() }),
  );
  useLayoutEffect(() => measureAgain(), []);
  if (measured?.camera !== camera) {
    const area = getArea();
    setMeasured({ camera, area });
    return area;
  }
  return measured.area;
}
