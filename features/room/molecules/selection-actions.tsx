"use client";

import {
  Columns3,
  Copy,
  CopyPlus,
  GitBranchPlus,
  Group,
  ListTree,
  Rows3,
  Spline,
  Trash2,
  Ungroup,
  Unlink,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, useSyncExternalStore } from "react";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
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
  // 付箋の上に出しているか下に出しているか。上なら書く欄を列の上に開く。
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
  /**
   * 子の付箋を書いて足す。送れなかったら false を返し、書いた文を残す。
   * descend は Tab で足したとき。足した子を選び直し、その下へ続けて書く。
   */
  onGrow: (content: string, options: { descend: boolean }) => boolean;
  /** 空の欄で Shift+Tab を押したとき、親の付箋を選び直す。親が無ければ false。 */
  onAscend?: () => boolean;
  /** Tab・Shift+Tab で選び直した付箋。選ぶ付箋が変わっても、この付箋なら欄と書きかけを残す。 */
  continueFrom?: string | null;
  /** Tab で足した子が届くのを待っている間。次の Tab・Enter を待たせる。 */
  continuing?: boolean;
  /** Esc で欄を閉じたとき。選び直しの途中をやめる。 */
  onClose?: () => void;
  /** 現れたときに欄を開いて始める（マインドマップの真ん中の付箋）。 */
  startOpen?: boolean;
  /** 今の付箋の本文。どの付箋の下に書くかを読み上げで伝える。 */
  parentLabel?: string;
  onConnect: () => void;
  onDisconnect: () => void;
  onArrange: () => void;
};

// Tab を押せる端末か。細かく指せる道具（マウス・トラックパッド）があれば、キーボードもあるとみなす。
const FINE_POINTER = "(any-pointer: fine)";
function subscribeFinePointer(onChange: () => void): () => void {
  const query = window.matchMedia?.(FINE_POINTER);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}
const hasFinePointer = () => window.matchMedia?.(FINE_POINTER).matches ?? true;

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
  // マインドマップの真ん中の付箋で始めるときだけ、開いた欄から始める。
  const [growing, setGrowing] = useState(
    () => branch?.startOpen === true && branch.actions.grow != null,
  );
  const [draft, setDraft] = useState("");
  const describedBy = useId();
  // Tab の無いスマホ・タブレットでは、見える案内に Tab を出さない。読み上げの説明とキーの案内は
  // 残す（読み上げを使う人はキーボードをつないでいることが多い）。
  const canTab = useSyncExternalStore(
    subscribeFinePointer,
    hasFinePointer,
    () => true,
  );
  const actions = branch?.actions;
  // 選ぶ付箋が変わったら、開いた欄と書きかけを前の付箋の子にしない。
  const growTarget = actions?.grow ?? null;
  const [openedFor, setOpenedFor] = useState(growTarget);
  if (openedFor !== growTarget) {
    setOpenedFor(growTarget);
    const continuing =
      growTarget !== null && branch?.continueFrom === growTarget;
    setGrowing(continuing);
    if (!continuing) setDraft("");
  }
  const focusOnOpen = useCallback((input: HTMLInputElement | null) => {
    input?.focus();
  }, []);
  const growOpen = growing && actions?.grow != null;
  const submitGrow = (descend = false) => {
    const content = draft.trim();
    if (!branch || content === "" || branch.continuing) return;
    if (branch.onGrow(content, { descend })) setDraft("");
  };
  const hasBranchAction =
    actions !== undefined &&
    (actions.grow !== null ||
      actions.connect !== null ||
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
            {actions.grow !== null ? (
              <button
                type="button"
                className={styles.option}
                aria-label={tb("grow")}
                aria-expanded={growOpen}
                title={tb("grow")}
                disabled={disabled}
                onClick={() => setGrowing((open) => !open)}
              >
                <GitBranchPlus aria-hidden="true" />
              </button>
            ) : null}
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
      {growOpen ? (
        <form
          className={styles.grow}
          onSubmit={(event) => {
            event.preventDefault();
            submitGrow();
          }}
        >
          <input
            // 押して開いた欄なので、開いたらそのまま書けるようにする。
            ref={focusOnOpen}
            className={styles.growInput}
            aria-label={tb("growLabel")}
            aria-describedby={describedBy}
            aria-keyshortcuts="Enter Tab Shift+Tab"
            placeholder={tb(
              canTab ? "growPlaceholder" : "growPlaceholderTouch",
            )}
            maxLength={NOTE_CONTENT_MAX_LENGTH}
            value={draft}
            disabled={disabled}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setGrowing(false);
                branch?.onClose?.();
                return;
              }
              // Tab で子へ下り、空の欄の Shift+Tab で親へ戻る。空の欄の Tab は止めず、
              // キーボードでほかの所へ移れるようにしておく。
              if (
                event.key === "Tab" &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                // 文が入っているときの Shift+Tab は、書いた文を残して前の所へ移る。
                if (!event.shiftKey && draft.trim() !== "") {
                  event.preventDefault();
                  submitGrow(true);
                } else if (
                  event.shiftKey &&
                  draft.trim() === "" &&
                  branch?.onAscend?.()
                )
                  event.preventDefault();
                return;
              }
              if (
                event.key !== "Enter" ||
                event.nativeEvent.isComposing ||
                event.keyCode === 229
              )
                return;
              event.preventDefault();
              submitGrow();
            }}
          />
          {/* 選び直すたびにどの付箋の下に書くかが変わるので、変わったら読み上げる。 */}
          <span id={describedBy} role="status" className="sr-only">
            {branch?.parentLabel
              ? tb("growUnder", { content: branch.parentLabel })
              : ""}
            {tb("growKeys")}
          </span>
          <button
            type="submit"
            className={styles.growSubmit}
            disabled={disabled || draft.trim() === ""}
          >
            {tb("growSubmit")}
          </button>
        </form>
      ) : null}
    </div>
  );
}
