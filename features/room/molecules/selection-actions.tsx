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
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import type { NoteArrangement } from "../logic/free-board-arrange";
import type { BranchActions } from "../logic/free-board-branches";
import styles from "./selection-actions.module.css";

export type SelectionActionsProps = {
  // 選んでいる付箋の枚数。2 枚以上で並べる操作を出す。
  count: number;
  disabled: boolean;
  onDuplicate: () => void;
  onArrange: (arrangement: NoteArrangement) => void;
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
  // 付箋を隠さないよう、ヒントは付箋と反対の側に出す。
  const hintSide = placement === "above" ? "top" : "bottom";
  return (
    <TooltipProvider>
      <div
        className={styles.stack}
        data-placement={placement}
        data-board-native-control
      >
        <div role="toolbar" aria-label={t("label")} className={styles.bar}>
          <Hint label={t("duplicate")} side={hintSide}>
            <button
              type="button"
              className={styles.option}
              aria-label={t("duplicate")}
              disabled={disabled}
              onClick={onDuplicate}
            >
              <Copy aria-hidden="true" />
            </button>
          </Hint>
          {onToggleAddMode ? (
            <Hint label={t("addMore")} side={hintSide}>
              <button
                type="button"
                className={styles.option}
                aria-label={t("addMore")}
                aria-pressed={addMode}
                disabled={disabled}
                onClick={onToggleAddMode}
              >
                <CopyPlus aria-hidden="true" />
              </button>
            </Hint>
          ) : null}
          {count > 1 ? (
            <>
              <span aria-hidden="true" className={styles.separator} />
              <Hint label={t("row")} side={hintSide}>
                <button
                  type="button"
                  className={styles.option}
                  aria-label={t("row")}
                  disabled={disabled}
                  onClick={() => onArrange("row")}
                >
                  <Columns3 aria-hidden="true" />
                </button>
              </Hint>
              <Hint label={t("column")} side={hintSide}>
                <button
                  type="button"
                  className={styles.option}
                  aria-label={t("column")}
                  disabled={disabled}
                  onClick={() => onArrange("column")}
                >
                  <Rows3 aria-hidden="true" />
                </button>
              </Hint>
            </>
          ) : null}
          {group && (group.onGroup || group.onUngroup) ? (
            <>
              <span aria-hidden="true" className={styles.separator} />
              {group.onGroup ? (
                <Hint label={t("group")} side={hintSide}>
                  <button
                    type="button"
                    className={styles.option}
                    aria-label={t("group")}
                    disabled={disabled}
                    onClick={group.onGroup}
                  >
                    <Group aria-hidden="true" />
                  </button>
                </Hint>
              ) : null}
              {group.onUngroup ? (
                <Hint label={t("ungroup")} side={hintSide}>
                  <button
                    type="button"
                    className={styles.option}
                    aria-label={t("ungroup")}
                    disabled={disabled}
                    onClick={group.onUngroup}
                  >
                    <Ungroup aria-hidden="true" />
                  </button>
                </Hint>
              ) : null}
            </>
          ) : null}
          {branch && actions && hasBranchAction ? (
            <>
              <span aria-hidden="true" className={styles.separator} />
              {actions.connect !== null ? (
                <Hint label={tb("connect")} side={hintSide}>
                  <button
                    type="button"
                    className={styles.option}
                    aria-label={tb("connect")}
                    disabled={disabled}
                    onClick={branch.onConnect}
                  >
                    <Spline aria-hidden="true" />
                  </button>
                </Hint>
              ) : null}
              {actions.arrange !== null ? (
                <Hint label={tb("arrange")} side={hintSide}>
                  <button
                    type="button"
                    className={styles.option}
                    aria-label={tb("arrange")}
                    disabled={disabled}
                    onClick={branch.onArrange}
                  >
                    <ListTree aria-hidden="true" />
                  </button>
                </Hint>
              ) : null}
              {actions.disconnect !== null ? (
                <Hint label={tb("disconnect")} side={hintSide}>
                  <button
                    type="button"
                    className={styles.option}
                    aria-label={tb("disconnect")}
                    disabled={disabled}
                    onClick={branch.onDisconnect}
                  >
                    <Unlink aria-hidden="true" />
                  </button>
                </Hint>
              ) : null}
            </>
          ) : null}
          {onDelete ? (
            <>
              <span aria-hidden="true" className={styles.separator} />
              <Hint label={t("delete")} side={hintSide}>
                <button
                  type="button"
                  className={styles.option}
                  aria-label={t("delete")}
                  disabled={disabled}
                  onClick={onDelete}
                >
                  <Trash2 aria-hidden="true" />
                </button>
              </Hint>
            </>
          ) : null}
        </div>
      </div>
    </TooltipProvider>
  );
}
