"use client";

import { Maximize2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { CanvasCamera } from "../logic/canvas-camera";
import { type LiveCamera, useLiveCamera } from "../logic/live-camera";
import {
  rectWhollyVisible,
  type ScreenArea,
  type ScreenRect,
  worldRectToScreen,
} from "../logic/screen-area";
import { useSettledArea } from "../logic/use-settled-area";

export type BoardFitAllButtonProps = {
  live: LiveCamera | undefined;
  camera: CanvasCamera;
  // 全体を表示したときに入る範囲（盤面の座標）。null なら出さない。
  worldBounds: ScreenRect | null;
  // 盤面のうち、上の帯や下の欄に隠れずに見えている範囲（盤面の左上を原点にした px）。
  getArea: () => ScreenArea | null;
  onFitAll: () => void;
};

/**
 * スマホ縦で寄っている間だけ、見えている範囲の右下に出す「全体を表示」（案 B）。
 * 全体が見えている間は出さない。
 */
export function BoardFitAllButton({
  live,
  camera,
  worldBounds,
  getArea,
  onFitAll,
}: BoardFitAllButtonProps) {
  const t = useTranslations("app.boardCanvas");
  const current = useLiveCamera(live, camera);
  const area = useSettledArea(camera, getArea);
  if (
    area === null ||
    worldBounds === null ||
    rectWhollyVisible(worldRectToScreen(worldBounds, current), area)
  )
    return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={t("fitToNotesHint")}
      className="pointer-events-auto absolute z-20 -translate-x-full -translate-y-full rounded-full shadow-tool"
      data-testid="board-fit-all"
      style={{ left: area.right - 12, top: area.bottom - 12 }}
      onClick={onFitAll}
    >
      <Maximize2 aria-hidden="true" />
    </Button>
  );
}
