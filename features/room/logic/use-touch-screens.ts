"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { TouchPage } from "@/contracts/touch-screen";
import {
  applyTouchOps,
  readTouchText,
  TOUCH_WRITING_MS,
  type TouchOp,
} from "@/contracts/touch-screen-ops";
import {
  addTouchEdit,
  EMPTY_TOUCH_BOARD,
  nextTouchUndo,
  receiveTouchMessage,
  rememberTouchUndo,
  type TouchBoardState,
  touchPagesOf,
} from "./touch-screen-state";

/** 触れる画面案 1 枚を見せて直すための口。 */
export type TouchScreenControls = {
  pages: TouchPage[];
  /** ほかの人が今書いている文の鍵。 */
  writing: readonly string[];
  canUndo: boolean;
  /** 部品を消す・並べる・足す。1 回ごとに元に戻せる。送れなかったら false。 */
  edit: (ops: TouchOp[]) => boolean;
  /** 書いている途中の文を送る。元に戻すのは、書き終えたときの 1 回にまとめる。 */
  write: (key: string, text: string) => boolean;
  /** 今書いている文を知らせる。書き終えたら null。 */
  startWriting: (key: string | null) => void;
  /** 書き終えた文を、書く前の文へ戻せるようにする。 */
  finishWriting: (key: string, before: string, after: string) => void;
  undo: () => void;
};

/** 続きのキャンバスの触れる画面案（ADR 0074）。部品 1 つずつ送り、届くまで手元に重ねる。 */
export function useTouchScreens({
  connected,
  send,
}: {
  connected: boolean;
  send: (message: ClientMessage) => boolean;
}): {
  /** 画面案のあるカード。 */
  cardIds: ReadonlySet<string>;
  controlsOf: (cardId: string) => TouchScreenControls | null;
  applyMessage: (message: ServerMessage) => boolean;
} {
  // 続けて押した操作が前の操作を見落とさないよう、描画を待たずに今の形を持つ。
  const latest = useRef<TouchBoardState>(EMPTY_TOUCH_BOARD);
  const [state, setState] = useState(EMPTY_TOUCH_BOARD);
  const update = useCallback((next: TouchBoardState) => {
    if (next === latest.current) return;
    latest.current = next;
    setState(next);
  }, []);

  // 書いている印は、書いている間くり返し届く。途切れたら（端末が眠ったなど）こちらで外す。
  const { writings } = state;
  useEffect(() => {
    if (writings.length === 0) return;
    const timer = setTimeout(
      () => update({ ...latest.current, writings: [] }),
      TOUCH_WRITING_MS,
    );
    return () => clearTimeout(timer);
  }, [writings, update]);

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      update(receiveTouchMessage(latest.current, message));
      return (
        message.type === "touch-screen:updated" ||
        message.type === "touch-screen:writings"
      );
    },
    [update],
  );

  const submit = useCallback(
    (cardId: string, ops: TouchOp[], undoable: boolean): boolean => {
      const pages = touchPagesOf(latest.current, cardId);
      const result = pages ? applyTouchOps(pages, ops) : null;
      if (!connected || !result) return false;
      const operationId = crypto.randomUUID();
      if (!send({ type: "touch-screen:edit", operationId, cardId, ops }))
        return false;
      update(
        addTouchEdit(
          latest.current,
          { operationId, cardId, ops },
          undoable ? result.undo : null,
        ),
      );
      return true;
    },
    [connected, send, update],
  );

  const controlsOf = useCallback(
    (cardId: string): TouchScreenControls | null => {
      const pages = touchPagesOf(state, cardId);
      if (!pages) return null;
      return {
        pages,
        writing: state.writings
          .filter((item) => item.cardId === cardId)
          .map((item) => item.key),
        canUndo: connected && nextTouchUndo(state, cardId) !== null,
        edit: (ops) => submit(cardId, ops, true),
        write: (key, text) => {
          const now = touchPagesOf(latest.current, cardId);
          if (now && readTouchText(now, key) === text) return true;
          return submit(cardId, [{ op: "set", key, text }], false);
        },
        startWriting: (key) => {
          if (connected)
            send({
              type: "touch-screen:writing",
              writing: key === null ? null : { cardId, key },
            });
        },
        finishWriting: (key, before, after) => {
          if (before === after) return;
          update(
            rememberTouchUndo(latest.current, {
              operationId: crypto.randomUUID(),
              cardId,
              ops: [{ op: "set", key, text: before, was: after }],
            }),
          );
        },
        undo: () => {
          const next = nextTouchUndo(latest.current, cardId);
          if (!next || !submit(cardId, next.entry.ops, false)) return;
          update({ ...latest.current, undo: next.rest });
        },
      };
    },
    [state, connected, send, submit, update],
  );
  const cardIds = useMemo(
    () => new Set(state.screens.map((screen) => screen.cardId)),
    [state.screens],
  );
  return { cardIds, controlsOf, applyMessage };
}
