"use client";

import { Eraser, Highlighter, Pencil, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  BOARD_STROKE_COLORS,
  BOARD_STROKE_WIDTHS,
  type BoardStrokeColor,
  type BoardStrokeKind,
  type BoardStrokeWidth,
} from "@/contracts/board-stroke";
import styles from "./pen-tool-options.module.css";
import { TOOL_ICON_SCALE } from "./tool-icon-scale";

export type PenToolOptionsProps = {
  kind: BoardStrokeKind;
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  erasing: boolean;
  canUndo: boolean;
  disabled: boolean;
  onKindChange: (kind: BoardStrokeKind) => void;
  onColorChange: (color: BoardStrokeColor) => void;
  onWidthChange: (width: BoardStrokeWidth) => void;
  onErasingChange: (erasing: boolean) => void;
  onUndo: () => void;
};

// ペンを選んでいる間、盤面の下の中央（書く欄の場所）に出す道具。
// ペン・蛍光ペン・消しゴム、色、太さ、取り消しを 1 つのまとまりにし、区切りは細い線だけにする。
export function PenToolOptions({
  kind,
  color,
  width,
  erasing,
  canUndo,
  disabled,
  onKindChange,
  onColorChange,
  onWidthChange,
  onErasingChange,
  onUndo,
}: PenToolOptionsProps) {
  const t = useTranslations("app.freeBoard.pen");
  const kinds: { kind: BoardStrokeKind; icon: ReactNode; keys: string }[] = [
    {
      kind: "pen",
      icon: (
        <Pencil aria-hidden="true" style={{ scale: TOOL_ICON_SCALE.pen }} />
      ),
      keys: "P",
    },
    {
      kind: "highlighter",
      icon: <Highlighter aria-hidden="true" />,
      keys: "Shift+P",
    },
  ];
  return (
    <TooltipProvider>
      <div
        role="toolbar"
        aria-label={t("toolbar")}
        className={`${styles.bar} board-hud`}
        data-testid="pen-tool-options"
      >
        {kinds.map((option) => (
          <Tooltip key={option.kind}>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={styles.option}
                aria-label={t(`kinds.${option.kind}`)}
                aria-keyshortcuts={option.keys}
                aria-pressed={!erasing && kind === option.kind}
                disabled={disabled}
                onClick={() => {
                  onKindChange(option.kind);
                  onErasingChange(false);
                }}
              >
                {option.icon}
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">
              {t(`kindHints.${option.kind}`)}
            </TooltipContent>
          </Tooltip>
        ))}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className={styles.option}
              aria-label={t("eraser")}
              aria-keyshortcuts="E"
              aria-pressed={erasing}
              disabled={disabled}
              onClick={() => onErasingChange(!erasing)}
            >
              <Eraser aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">{t("eraserHint")}</TooltipContent>
        </Tooltip>
        <span
          aria-hidden="true"
          className={`${styles.separator} ${styles.colorsSeparator}`}
        />
        {/* スマホ縦では色だけを 2 段目に並べ、道具を 2 段に収める。 */}
        <span className={styles.colors}>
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
        </span>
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
          aria-label={t("undo")}
          disabled={disabled || !canUndo}
          onClick={onUndo}
        >
          <Undo2
            aria-hidden="true"
            style={{ scale: TOOL_ICON_SCALE.history }}
          />
        </button>
      </div>
    </TooltipProvider>
  );
}
