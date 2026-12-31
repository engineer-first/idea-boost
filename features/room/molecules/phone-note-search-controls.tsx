"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { CanvasCamera } from "../logic/canvas-camera";
import type { ScreenArea } from "../logic/screen-area";
import { useSettledArea } from "../logic/use-settled-area";
import { NoteSearchReturnButton } from "./note-search-bar";

export type PhoneNoteSearchControlsProps = {
  camera: CanvasCamera;
  // 盤面のうち、上の帯や下の欄に隠れずに見えている範囲（盤面の左上を原点にした px）。
  getArea: () => ScreenArea | null;
  onOpen: () => void;
  /** 渡すと「元の場所」を出す。 */
  onReturn?: () => void;
};

/** スマホ縦で、左下の道具と同じ段の右端に出す「付箋を探す」と、探した後の「元の場所」。 */
export function PhoneNoteSearchControls({
  camera,
  getArea,
  onOpen,
  onReturn,
}: PhoneNoteSearchControlsProps) {
  const t = useTranslations("app.boardSearch");
  return (
    <>
      <div
        className="pointer-events-none absolute right-3 bottom-3 z-40"
        data-board-fit-edge="bottom"
      >
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t("open")}
          className="pointer-events-auto size-11 rounded-xl shadow-tool [&_svg:not([class*='size-'])]:size-5"
          data-testid="note-search-open"
          onClick={onOpen}
        >
          <Search aria-hidden="true" />
        </Button>
      </div>
      {onReturn ? (
        <ReturnAboveFitAll
          camera={camera}
          getArea={getArea}
          onReturn={onReturn}
        />
      ) : null}
    </>
  );
}

// 「全体を表示」（見えている範囲の右下）の上に積む。
function ReturnAboveFitAll({
  camera,
  getArea,
  onReturn,
}: Pick<PhoneNoteSearchControlsProps, "camera" | "getArea"> & {
  onReturn: () => void;
}) {
  const area = useSettledArea(camera, getArea);
  if (area === null) return null;
  return (
    <div
      className="pointer-events-none absolute z-20 -translate-x-full -translate-y-full"
      style={{ left: area.right - 12, top: area.bottom - 56 }}
    >
      <NoteSearchReturnButton onClick={onReturn} />
    </div>
  );
}
