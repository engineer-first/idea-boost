"use client";

import { BringToFront, SendToBack, Trash2 } from "lucide-react";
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
import styles from "./board-shape-actions.module.css";
import { BoardFillIcon, TEXT_SIZE_SAMPLE_PX } from "./board-shape-icon";
import bar from "./selection-actions.module.css";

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

// つまみの段は 25% 刻みで、左が薄い（25）・右が濃い（100）。
const OPACITY_STEPS = [...BOARD_SHAPE_OPACITIES].sort((a, b) => a - b);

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
  const separator = <span aria-hidden="true" className={bar.separator} />;
  // スマホ縦では色を 1 段目に並べ、残りを 2 段目にまとめる（3 段に崩さない）。
  const firstSeparator = (
    <span
      aria-hidden="true"
      className={`${bar.separator} ${styles.colorsSeparator}`}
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
      className={`${bar.bar} pointer-events-auto shrink-0`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className={styles.colors}>
        {BOARD_STROKE_COLORS.map((option) => (
          <button
            key={option}
            type="button"
            className={bar.option}
            aria-label={tPen(`colors.${option}`)}
            aria-pressed={color === option}
            disabled={disabled}
            onClick={() => onColorChange(option)}
          >
            <span
              aria-hidden="true"
              className={styles.swatch}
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
              className={bar.option}
              aria-label={t(`sizes.${size}`)}
              aria-pressed={textSize === size}
              disabled={disabled}
              onClick={() => onTextSizeChange(size)}
            >
              <span
                aria-hidden="true"
                className={styles.sample}
                style={{ fontSize: TEXT_SIZE_SAMPLE_PX[size] }}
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
            className={bar.option}
            aria-label={t("fill")}
            aria-pressed={fill === "light"}
            disabled={disabled}
            onClick={() => onFillChange(fill === "light" ? "none" : "light")}
          >
            <BoardFillIcon />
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
        className={styles.opacity}
        onChange={(event) => {
          const next = OPACITY_STEPS[Number(event.target.value)];
          if (next !== undefined) onOpacityChange(next);
        }}
      />
      {separator}
      <button
        type="button"
        className={bar.option}
        aria-label={t("front")}
        disabled={disabled}
        onClick={onBringToFront}
      >
        <BringToFront aria-hidden="true" />
      </button>
      <button
        type="button"
        className={bar.option}
        aria-label={t("back")}
        disabled={disabled}
        onClick={onSendToBack}
      >
        <SendToBack aria-hidden="true" />
      </button>
      <button
        type="button"
        className={bar.option}
        aria-label={t("delete")}
        disabled={disabled}
        onClick={(event) => deleteAndKeepFocus(event.currentTarget)}
      >
        <Trash2 aria-hidden="true" />
      </button>
    </div>
  );
}
