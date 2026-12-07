"use client";

import { Columns3, Copy, Rows3 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { NoteArrangement } from "../logic/free-board-arrange";
import styles from "./selection-actions.module.css";

export type SelectionActionsProps = {
  // 選んでいる付箋の枚数。2 枚以上で並べる操作を出す。
  count: number;
  disabled: boolean;
  onDuplicate: () => void;
  onArrange: (arrangement: NoteArrangement) => void;
};

// フリーボードで選んだ付箋のすぐ上に出す、小さな操作の列。
// 前に出すのは選んだときに済むので置かず、鍵（ロック）も置かない。
export function SelectionActions({
  count,
  disabled,
  onDuplicate,
  onArrange,
}: SelectionActionsProps) {
  const t = useTranslations("app.freeBoard.selection");
  return (
    <div
      role="toolbar"
      aria-label={t("label")}
      className={styles.bar}
      data-board-native-control
    >
      <button
        type="button"
        className={styles.option}
        aria-label={t("duplicate")}
        title={t("duplicate")}
        disabled={disabled}
        onClick={onDuplicate}
      >
        <Copy aria-hidden="true" />
      </button>
      {count > 1 ? (
        <>
          <span aria-hidden="true" className={styles.separator} />
          <button
            type="button"
            className={styles.option}
            aria-label={t("row")}
            title={t("row")}
            disabled={disabled}
            onClick={() => onArrange("row")}
          >
            <Columns3 aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.option}
            aria-label={t("column")}
            title={t("column")}
            disabled={disabled}
            onClick={() => onArrange("column")}
          >
            <Rows3 aria-hidden="true" />
          </button>
        </>
      ) : null}
    </div>
  );
}
