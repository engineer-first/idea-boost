"use client";

import { Eraser, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  BOARD_STROKE_COLORS,
  BOARD_STROKE_WIDTHS,
  type BoardStrokeColor,
  type BoardStrokeWidth,
} from "@/contracts/board-stroke";
import styles from "./pen-tool-options.module.css";
import { TOOL_ICON_SCALE } from "./tool-icon-scale";

export type PenToolOptionsProps = {
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  erasing: boolean;
  canUndo: boolean;
  disabled: boolean;
  onColorChange: (color: BoardStrokeColor) => void;
  onWidthChange: (width: BoardStrokeWidth) => void;
  onErasingChange: (erasing: boolean) => void;
  onUndo: () => void;
};

// ペンを選んでいる間、盤面の下の中央（書く欄の場所）に出す道具。
// 色・太さ・消しゴム・取り消しを 1 つのまとまりにし、区切りは細い線だけにする。
export function PenToolOptions({
  color,
  width,
  erasing,
  canUndo,
  disabled,
  onColorChange,
  onWidthChange,
  onErasingChange,
  onUndo,
}: PenToolOptionsProps) {
  const t = useTranslations("app.freeBoard.pen");
  return (
    <div
      role="toolbar"
      aria-label={t("toolbar")}
      className={`${styles.bar} board-hud`}
      data-testid="pen-tool-options"
    >
      {BOARD_STROKE_COLORS.map((option) => (
        <button
          key={option}
          type="button"
          className={styles.option}
          aria-label={t(`colors.${option}`)}
          aria-pressed={!erasing && color === option}
          disabled={disabled}
          onClick={() => {
            onColorChange(option);
            onErasingChange(false);
          }}
        >
          <span
            aria-hidden="true"
            className={styles.swatch}
            style={{ background: `var(--ib-color-pen-${option})` }}
          />
        </button>
      ))}
      <span aria-hidden="true" className={styles.separator} />
      {BOARD_STROKE_WIDTHS.map((option) => (
        <button
          key={option}
          type="button"
          className={styles.option}
          aria-label={t(`widths.${option}`)}
          aria-pressed={!erasing && width === option}
          disabled={disabled}
          onClick={() => {
            onWidthChange(option);
            onErasingChange(false);
          }}
        >
          <span
            aria-hidden="true"
            className={styles.dot}
            style={{ width: option + 4, height: option + 4 }}
          />
        </button>
      ))}
      <span aria-hidden="true" className={styles.separator} />
      <button
        type="button"
        className={styles.option}
        aria-label={t("eraser")}
        aria-pressed={erasing}
        disabled={disabled}
        onClick={() => onErasingChange(!erasing)}
      >
        <Eraser aria-hidden="true" />
      </button>
      <button
        type="button"
        className={styles.option}
        aria-label={t("undo")}
        disabled={disabled || !canUndo}
        onClick={onUndo}
      >
        <Undo2 aria-hidden="true" style={{ scale: TOOL_ICON_SCALE.history }} />
      </button>
    </div>
  );
}
