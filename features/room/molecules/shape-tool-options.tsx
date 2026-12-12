"use client";

import { Square } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  BOARD_BOX_SHAPE_KINDS,
  BOARD_LINE_SHAPE_KINDS,
  BOARD_TEXT_SIZES,
  type BoardShapeFill,
  type BoardTextSize,
} from "@/contracts/board-shape";
import {
  BOARD_STROKE_COLORS,
  type BoardStrokeColor,
} from "@/contracts/board-stroke";
import type { DrawShapeKind } from "../logic/use-shape-tool";
import { BoardShapeIcon } from "./board-shape-icon";
import styles from "./pen-tool-options.module.css";

export type ShapeToolOptionsProps =
  | {
      mode: "shape";
      shapeKind: DrawShapeKind;
      fill: BoardShapeFill;
      color: BoardStrokeColor;
      disabled: boolean;
      onShapeKindChange: (kind: DrawShapeKind) => void;
      onFillChange: (fill: BoardShapeFill) => void;
      onColorChange: (color: BoardStrokeColor) => void;
    }
  | {
      mode: "text";
      textSize: BoardTextSize;
      color: BoardStrokeColor;
      disabled: boolean;
      onTextSizeChange: (size: BoardTextSize) => void;
      onColorChange: (color: BoardStrokeColor) => void;
    };

// 字の大きさの見本の大きさ（px）。小・中・大の違いが一目で分かる差にする。
const SIZE_SAMPLE_PX: Record<BoardTextSize, number> = { s: 12, m: 16, l: 22 };

/**
 * 図形・文字を選んでいる間、盤面の下の中央（ペンの帯と同じ所）に出す道具。
 * 図形は 四角・丸・三角｜線・矢印｜色｜うすく塗る、文字は 大きさ 3 つ｜色。区切りは細い線だけにする。
 */
export function ShapeToolOptions(props: ShapeToolOptionsProps) {
  const t = useTranslations("app.freeBoard.shapes");
  const tPen = useTranslations("app.freeBoard.pen");
  const { color, disabled, onColorChange } = props;
  const separator = <span aria-hidden="true" className={styles.separator} />;
  const kindButton = (kind: DrawShapeKind) =>
    props.mode === "shape" ? (
      <button
        key={kind}
        type="button"
        className={styles.option}
        aria-label={t(`kinds.${kind}`)}
        aria-pressed={props.shapeKind === kind}
        disabled={disabled}
        onClick={() => props.onShapeKindChange(kind)}
      >
        <BoardShapeIcon kind={kind} />
      </button>
    ) : null;
  return (
    <div
      role="toolbar"
      aria-label={t(props.mode === "shape" ? "shapeToolbar" : "textToolbar")}
      className={`${styles.bar} board-hud`}
      data-testid="shape-tool-options"
    >
      {props.mode === "shape" ? (
        <>
          {BOARD_BOX_SHAPE_KINDS.map(kindButton)}
          {separator}
          {BOARD_LINE_SHAPE_KINDS.map(kindButton)}
        </>
      ) : (
        BOARD_TEXT_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            className={styles.option}
            aria-label={t(`sizes.${size}`)}
            aria-pressed={props.textSize === size}
            disabled={disabled}
            onClick={() => props.onTextSizeChange(size)}
          >
            <span
              aria-hidden="true"
              className="font-bold leading-none"
              style={{ fontSize: SIZE_SAMPLE_PX[size] }}
            >
              A
            </span>
          </button>
        ))
      )}
      <span
        aria-hidden="true"
        className={`${styles.separator} ${styles.colorsSeparator}`}
      />
      {/* スマホ縦では色だけを 2 段目に並べる（ペンの帯と同じ）。 */}
      <span className={styles.colors}>
        {BOARD_STROKE_COLORS.map((option) => (
          <button
            key={option}
            type="button"
            className={styles.option}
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
      </span>
      {props.mode === "shape" ? (
        <>
          {separator}
          <button
            type="button"
            className={styles.option}
            aria-label={t("fill")}
            aria-pressed={props.fill === "light"}
            // 線・矢印には塗りが無い。
            disabled={
              disabled ||
              (BOARD_LINE_SHAPE_KINDS as readonly string[]).includes(
                props.shapeKind,
              )
            }
            onClick={() =>
              props.onFillChange(props.fill === "light" ? "none" : "light")
            }
          >
            <Square aria-hidden="true" fill="currentColor" fillOpacity={0.25} />
          </button>
        </>
      ) : null}
    </div>
  );
}
