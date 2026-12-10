"use client";

import {
  Columns3,
  Copy,
  CopyPlus,
  Group,
  ListTree,
  Rows3,
  Spline,
  Trash2,
  Ungroup,
  Unlink,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { NoteArrangement } from "../logic/free-board-arrange";
import type { BranchActions } from "../logic/free-board-branches";
import styles from "./selection-actions.module.css";

export type SelectionActionsProps = {
  // 選んでいる付箋の枚数。2 枚以上で並べる操作を出す。
  count: number;
  disabled: boolean;
  // 本流の整理ではグループの操作だけを出すので、複製・並べるは渡さない。
  onDuplicate?: () => void;
  onArrange?: (arrangement: NoteArrangement) => void;
  // スマホ縦は Shift もドラッグの範囲選択も無いので、押している間はタップした付箋を選んだ付箋に足す。
  addMode?: boolean;
  onToggleAddMode?: () => void;
  // フリーボードの枝。枝を切ったボードでは渡さない。
  branch?: SelectionBranchProps;
  // 付箋の上に出しているか下に出しているか。
  placement?: "above" | "below";
  // フリーボードのグループ。出せない操作は null。
  group?: {
    onGroup: (() => void) | null;
    onUngroup: (() => void) | null;
  };
  // 選んだ付箋を消す。自分の付箋だけを選んでいるときに渡す。
  onDelete?: () => void;
};

export type SelectionBranchProps = {
  actions: BranchActions;
  onConnect: () => void;
  onDisconnect: () => void;
  onArrange: () => void;
};

// フリーボードで選んだ付箋のすぐ上に出す、小さな操作の列。
// 前に出すのは選んだときに済むので置かず、鍵（ロック）も置かない。
export function SelectionActions({
  count,
  disabled,
  onDuplicate,
  onArrange,
  addMode = false,
  onToggleAddMode,
  branch,
  placement = "below",
  group,
  onDelete,
}: SelectionActionsProps) {
  const t = useTranslations("app.freeBoard.selection");
  const tb = useTranslations("app.freeBoard.branch");
  const actions = branch?.actions;
  const hasBranchAction =
    actions !== undefined &&
    (actions.connect !== null ||
      actions.disconnect !== null ||
      actions.arrange !== null);
  return (
    <div
      className={styles.stack}
      data-placement={placement}
      data-board-native-control
    >
      <div role="toolbar" aria-label={t("label")} className={styles.bar}>
        {onDuplicate ? (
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
        ) : null}
        {onToggleAddMode ? (
          <button
            type="button"
            className={styles.option}
            aria-label={t("addMore")}
            aria-pressed={addMode}
            title={t("addMore")}
            disabled={disabled}
            onClick={onToggleAddMode}
          >
            <CopyPlus aria-hidden="true" />
          </button>
        ) : null}
        {count > 1 && onArrange ? (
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
        {group && (group.onGroup || group.onUngroup) ? (
          <>
            {onDuplicate ? (
              <span aria-hidden="true" className={styles.separator} />
            ) : null}
            {group.onGroup ? (
              <button
                type="button"
                className={styles.option}
                aria-label={t("group")}
                title={t("group")}
                disabled={disabled}
                onClick={group.onGroup}
              >
                <Group aria-hidden="true" />
              </button>
            ) : null}
            {group.onUngroup ? (
              <button
                type="button"
                className={styles.option}
                aria-label={t("ungroup")}
                title={t("ungroup")}
                disabled={disabled}
                onClick={group.onUngroup}
              >
                <Ungroup aria-hidden="true" />
              </button>
            ) : null}
          </>
        ) : null}
        {branch && actions && hasBranchAction ? (
          <>
            <span aria-hidden="true" className={styles.separator} />
            {actions.connect !== null ? (
              <button
                type="button"
                className={styles.option}
                aria-label={tb("connect")}
                title={tb("connect")}
                disabled={disabled}
                onClick={branch.onConnect}
              >
                <Spline aria-hidden="true" />
              </button>
            ) : null}
            {actions.arrange !== null ? (
              <button
                type="button"
                className={styles.option}
                aria-label={tb("arrange")}
                title={tb("arrange")}
                disabled={disabled}
                onClick={branch.onArrange}
              >
                <ListTree aria-hidden="true" />
              </button>
            ) : null}
            {actions.disconnect !== null ? (
              <button
                type="button"
                className={styles.option}
                aria-label={tb("disconnect")}
                title={tb("disconnect")}
                disabled={disabled}
                onClick={branch.onDisconnect}
              >
                <Unlink aria-hidden="true" />
              </button>
            ) : null}
          </>
        ) : null}
        {onDelete ? (
          <>
            <span aria-hidden="true" className={styles.separator} />
            <button
              type="button"
              className={styles.option}
              aria-label={t("delete")}
              title={t("delete")}
              disabled={disabled}
              onClick={onDelete}
            >
              <Trash2 aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
