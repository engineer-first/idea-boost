"use client";

import { BringToFront, SendToBack, Square, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  BOARD_SHAPE_OPACITIES,
  BOARD_TEXT_SIZES,
  type BoardShapeFill,
  type BoardShapeOpacity,
  type BoardTextSize,
} from "@/contracts/board-shape";
import {
  BOARD_STROKE_COLORS,
  type BoardStrokeColor,
} from "@/contracts/board-stroke";

export type BoardShapeActionsProps = {
  /** 選んだ物に共通の値。ばらばらなら null（どれも押された見た目にしない）。 */
  color: BoardStrokeColor | null;
  opacity: BoardShapeOpacity | null;
  /** 文字を選んでいるときだけ出す。 */
  textSize?: BoardTextSize | null;
  /** 図形（四角・丸・三角）を選んでいるときだけ出す。 */
  fill?: BoardShapeFill | null;
  disabled?: boolean;
  onColorChange: (color: BoardStrokeColor) => void;
  onOpacityChange: (opacity: BoardShapeOpacity) => void;
  onTextSizeChange: (size: BoardTextSize) => void;
  onFillChange: (fill: BoardShapeFill) => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onDelete: () => void;
};

// 字の大きさの見本の大きさ（px）。
const SIZE_SAMPLE_PX: Record<BoardTextSize, number> = { s: 11, m: 14, l: 18 };
// つまみの段は 25% 刻みで、左が薄い（25）・右が濃い（100）。
const OPACITY_STEPS = [...BOARD_SHAPE_OPACITIES].sort((a, b) => a - b);

const optionClass =
  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-foreground hover:bg-muted disabled:cursor-default disabled:opacity-40 aria-pressed:bg-muted aria-pressed:shadow-[inset_0_0_0_2px_var(--ib-color-state-select)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&_svg]:size-4 pointer-coarse:size-11 pointer-coarse:[&_svg]:size-5";

/**
 * 図形・線・矢印・文字を選んだときの操作の列（フリーボードだけ）。色、文字の大きさ、うすく塗る、透明度、前へ、後ろへ、消す。
 * 盤面が画面の座標に置き、拡大しても大きさを変えない（付箋・画面の操作の列と同じ）。
 */
export function BoardShapeActions({
  color,
  opacity,
  textSize,
  fill,
  disabled = false,
  onColorChange,
  onOpacityChange,
  onTextSizeChange,
  onFillChange,
  onBringToFront,
  onSendToBack,
  onDelete,
}: BoardShapeActionsProps) {
  const t = useTranslations("app.freeBoard.shapes");
  const tPen = useTranslations("app.freeBoard.pen");
  const separator = (
    <span
      aria-hidden="true"
      className="mx-1 h-5 w-px shrink-0 bg-border max-sm:mx-0.5"
    />
  );
  // スマホ縦では色を 1 段目に並べ、残りを 2 段目にまとめる（3 段に崩さない）。
  const firstSeparator = (
    <span
      aria-hidden="true"
      className="mx-1 h-5 w-px shrink-0 bg-border max-sm:hidden"
    />
  );
  const opacityIndex = OPACITY_STEPS.indexOf(opacity ?? 100);

  // 消した物にあったフォーカスを板へ戻し、続けて Ctrl/⌘+Z で戻せるようにする。
  function deleteAndKeepFocus(from: HTMLElement) {
    const board = from.parentElement?.closest<HTMLElement>("[tabindex]");
    onDelete();
    board?.focus({ preventScroll: true });
  }

  return (
    <div
      role="toolbar"
      aria-label={t("menu")}
      data-board-shape-ui=""
      data-testid="board-shape-actions"
      className="pointer-events-auto flex max-w-full shrink-0 flex-wrap items-center gap-0.5 rounded-xl border border-border bg-background p-1 shadow-tool"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-0.5 max-sm:basis-full max-sm:justify-between">
        {BOARD_STROKE_COLORS.map((option) => (
          <button
            key={option}
            type="button"
            className={optionClass}
            aria-label={tPen(`colors.${option}`)}
            aria-pressed={color === option}
            disabled={disabled}
            onClick={() => onColorChange(option)}
          >
            <span
              aria-hidden="true"
              className="size-4 rounded-full shadow-[inset_0_0_0_1px_var(--ib-color-line-strong)]"
              style={{ background: `var(--ib-color-pen-${option})` }}
            />
          </button>
        ))}
      </div>
      {textSize !== undefined ? (
        <>
          {firstSeparator}
          {BOARD_TEXT_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              className={optionClass}
              aria-label={t(`sizes.${size}`)}
              aria-pressed={textSize === size}
              disabled={disabled}
              onClick={() => onTextSizeChange(size)}
            >
              <span
                aria-hidden="true"
                className="font-bold leading-none"
                style={{ fontSize: SIZE_SAMPLE_PX[size] }}
              >
                A
              </span>
            </button>
          ))}
        </>
      ) : null}
      {fill !== undefined ? (
        <>
          {textSize !== undefined ? separator : firstSeparator}
          <button
            type="button"
            className={optionClass}
            aria-label={t("fill")}
            aria-pressed={fill === "light"}
            disabled={disabled}
            onClick={() => onFillChange(fill === "light" ? "none" : "light")}
          >
            <Square aria-hidden="true" fill="currentColor" fillOpacity={0.25} />
          </button>
        </>
      ) : null}
      {textSize !== undefined || fill !== undefined
        ? separator
        : firstSeparator}
      <input
        type="range"
        aria-label={t("opacity")}
        aria-valuetext={`${opacity ?? 100}%`}
        min={0}
        max={OPACITY_STEPS.length - 1}
        step={1}
        value={opacityIndex < 0 ? OPACITY_STEPS.length - 1 : opacityIndex}
        disabled={disabled}
        className="mx-1 w-20 shrink-0 cursor-pointer max-sm:w-14 accent-[var(--ib-color-state-select)]"
        onChange={(event) => {
          const next = OPACITY_STEPS[Number(event.target.value)];
          if (next !== undefined) onOpacityChange(next);
        }}
      />
      {separator}
      <button
        type="button"
        className={optionClass}
        aria-label={t("front")}
        disabled={disabled}
        onClick={onBringToFront}
      >
        <BringToFront aria-hidden="true" />
      </button>
      <button
        type="button"
        className={optionClass}
        aria-label={t("back")}
        disabled={disabled}
        onClick={onSendToBack}
      >
        <SendToBack aria-hidden="true" />
      </button>
      <button
        type="button"
        className={optionClass}
        aria-label={t("delete")}
        disabled={disabled}
        onClick={(event) => deleteAndKeepFocus(event.currentTarget)}
      >
        <Trash2 aria-hidden="true" />
      </button>
    </div>
  );
}
