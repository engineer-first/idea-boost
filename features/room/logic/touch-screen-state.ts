// 触れる画面案（ADR 0074）の、この画面での畳み込み。真実は続きのルームの RoomDO で、
// 送った操作は届くまで手元に重ねて見せる。
import type { ServerMessage } from "@/contracts/room-protocol";
import type { TouchPage } from "@/contracts/touch-screen";
import {
  applyTouchOps,
  type TouchOp,
  type TouchScreenState,
  type TouchWriting,
} from "@/contracts/touch-screen-ops";

export type TouchEdit = {
  operationId: string;
  cardId: string;
  ops: TouchOp[];
};
export type TouchBoardState = {
  screens: readonly TouchScreenState[];
  /** ほかの人が今書いている文。 */
  writings: readonly TouchWriting[];
  /** 送って、まだ返事の来ていない操作。 */
  pending: readonly TouchEdit[];
  /** 取り消すときに当てる操作。新しい物が後ろ。 */
  undo: readonly TouchEdit[];
};
export const EMPTY_TOUCH_BOARD: TouchBoardState = {
  screens: [],
  writings: [],
  pending: [],
  undo: [],
};
/** 1 枚あたりに覚える、元に戻せる操作の数。 */
const UNDO_MAX = 50;

const without = (edits: readonly TouchEdit[], operationId: string) =>
  edits.filter((edit) => edit.operationId !== operationId);

export function receiveTouchMessage(
  state: TouchBoardState,
  message: ServerMessage,
): TouchBoardState {
  switch (message.type) {
    case "snapshot":
      // 入り直す前に送って返事の無い操作は、届いていれば snapshot に入っている。
      return {
        ...state,
        screens: message.touchScreens ?? [],
        writings: message.touchWritings ?? [],
        pending: [],
      };
    case "touch-screen:updated": {
      const { screen, operationId } = message;
      const known = state.screens.find((item) => item.cardId === screen.cardId);
      return {
        ...state,
        screens: !known
          ? [...state.screens, screen]
          : known.revision >= screen.revision
            ? state.screens
            : state.screens.map((item) => (item === known ? screen : item)),
        pending: operationId
          ? without(state.pending, operationId)
          : state.pending,
      };
    }
    case "touch-screen:writings":
      return { ...state, writings: message.writings };
    case "error": {
      const { operationId } = message;
      return operationId &&
        state.pending.some((edit) => edit.operationId === operationId)
        ? {
            ...state,
            pending: without(state.pending, operationId),
            undo: without(state.undo, operationId),
          }
        : state;
    }
    default:
      return state;
  }
}

/** 届いた形に、返事待ちの自分の操作を重ねた今の画面。画面案の無いカードは null。 */
export function touchPagesOf(
  state: TouchBoardState,
  cardId: string,
): TouchPage[] | null {
  const screen = state.screens.find((item) => item.cardId === cardId);
  if (!screen) return null;
  return state.pending
    .filter((edit) => edit.cardId === cardId)
    .reduce(
      (pages, edit) => applyTouchOps(pages, edit.ops)?.pages ?? pages,
      screen.pages,
    );
}

/** 送った操作を手元に重ねる。undo は、この操作を元に戻せるようにするとき渡す。 */
export function addTouchEdit(
  state: TouchBoardState,
  edit: TouchEdit,
  undo: TouchOp[] | null,
): TouchBoardState {
  return {
    ...state,
    pending: [...state.pending, edit],
    undo: undo
      ? rememberTouchUndo(state, { ...edit, ops: undo }).undo
      : state.undo,
  };
}

export function rememberTouchUndo(
  state: TouchBoardState,
  entry: TouchEdit,
): TouchBoardState {
  const own = state.undo.filter((item) => item.cardId === entry.cardId);
  const oldest = own.length >= UNDO_MAX ? own[0] : null;
  return {
    ...state,
    undo: [...state.undo.filter((item) => item !== oldest), entry],
  };
}

/**
 * 次に元に戻す操作。ほかの人がその後に直した・消した物は戻せないので飛ばす。
 * rest は、選んだ物と飛ばした物を除いた残り。
 */
export function nextTouchUndo(
  state: TouchBoardState,
  cardId: string,
): { entry: TouchEdit; rest: readonly TouchEdit[] } | null {
  const pages = touchPagesOf(state, cardId);
  if (!pages) return null;
  let rest = state.undo;
  for (;;) {
    const entry = rest.findLast((item) => item.cardId === cardId);
    if (!entry) return null;
    rest = rest.filter((item) => item !== entry);
    if (applyTouchOps(pages, entry.ops)) return { entry, rest };
  }
}
