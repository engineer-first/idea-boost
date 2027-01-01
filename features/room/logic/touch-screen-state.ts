// 触れる画面案（ADR 0074）の、この画面での畳み込み。真実は続きのルームの RoomDO で、
// 送った操作は届くまで手元に重ねて見せる。
import type { CardRequest } from "@/contracts/card-requests";
import type { ServerMessage } from "@/contracts/room-protocol";
import type { TouchPage } from "@/contracts/touch-screen";
import {
  applyTouchOp,
  applyTouchOps,
  readTouchText,
  type TouchOp,
  type TouchScreenState,
  type TouchWriting,
  touchOpBlocked,
  touchTextKeys,
} from "@/contracts/touch-screen-ops";

export type TouchEdit = {
  operationId: string;
  cardId: string;
  ops: TouchOp[];
  /** 「元に戻す」で送ったときの、履歴の元の行。断られたら履歴へ戻す。 */
  undone?: TouchEdit;
  /** 当てられる操作だけを当てる（AI の直しの後に、人が一部を直していても残りを戻せる）。 */
  partial?: boolean;
};
/**
 * 書きかけの文 1 つ。保存されたと分かるまで手元に持ち、欄が消えても通信が切れても失わない。
 * 送るときは、もとにした文（base か、最後に送った文）のままのときだけ書き換える。
 */
export type TouchDraft = {
  cardId: string;
  key: string;
  text: string;
  /** 書き始める前の文。元に戻すときに使う。 */
  before: string;
  /** 保存されていると分かっている、この文のもと。 */
  base: string;
  /** 送って、まだ返事の来ていない文。古い順。 */
  sent: readonly { operationId: string; text: string }[];
  /** 欄にいる。 */
  focused: boolean;
  /** 変換中か、打った直後。落ち着くまで送らない。 */
  typing: boolean;
  /** 書いている間に文が変わった・断られた。本人が選ぶまで送らない。 */
  refused: boolean;
};
export type TouchBoardState = {
  screens: readonly TouchScreenState[];
  /** ほかの人が今書いている文。 */
  writings: readonly TouchWriting[];
  /** 送って、まだ返事の来ていない操作。 */
  pending: readonly TouchEdit[];
  /** 取り消すときに当てる操作。新しい物が後ろ。 */
  undo: readonly TouchEdit[];
  drafts: readonly TouchDraft[];
  /** もう「元に戻す」に入れた、自分の AI の直しの依頼。 */
  aiEdits: ReadonlySet<string>;
  /** この画面から送った操作。届いた直しが自分の物かを見分ける。 */
  sentIds: ReadonlySet<string>;
  /** ほかの人が最後に書いた文。鍵は `<カード>:<文の鍵>`。元に戻すときに、消さないために使う。 */
  othersTexts: ReadonlyMap<string, string>;
};
export const EMPTY_TOUCH_BOARD: TouchBoardState = {
  screens: [],
  writings: [],
  pending: [],
  undo: [],
  drafts: [],
  aiEdits: new Set(),
  sentIds: new Set(),
  othersTexts: new Map(),
};
/** 自分の AI の直しも、自分の操作と同じように元に戻せるようにする。 */
function rememberAiEdits(
  state: TouchBoardState,
  requests: readonly CardRequest[],
): TouchBoardState {
  // 戻し済みと届いた直しは、ほかのタブで戻した物や、返事の前に切れて履歴へ戻した物でも、もう戻せる物に残さない。
  const used = new Set(
    requests
      .filter((item) => item.kind === "touch-edit" && item.undo.length === 0)
      .map((item) => item.id),
  );
  const isUsed = (edit?: TouchEdit) => !!edit && used.has(edit.operationId);
  let next =
    state.undo.some(isUsed) || state.pending.some((edit) => isUsed(edit.undone))
      ? {
          ...state,
          undo: state.undo.filter((edit) => !isUsed(edit)),
          // 返事待ちの「元に戻す」が断られても、履歴へ戻さない。
          pending: state.pending.map((edit) =>
            isUsed(edit.undone) ? { ...edit, undone: undefined } : edit,
          ),
        }
      : state;
  // 新しい順に届くので、古い方から入れる。
  for (const request of requests.toReversed()) {
    if (
      request.kind !== "touch-edit" ||
      request.undo.length === 0 ||
      next.aiEdits.has(request.id)
    )
      continue;
    next = rememberTouchUndo(
      { ...next, aiEdits: new Set(next.aiEdits).add(request.id) },
      {
        operationId: request.id,
        cardId: request.cardId,
        ops: request.undo,
        partial: true,
      },
    );
  }
  return next;
}
/** 1 枚あたりに覚える、元に戻せる操作の数。 */
const UNDO_MAX = 50;

const without = (edits: readonly TouchEdit[], operationId: string) =>
  edits.filter((edit) => edit.operationId !== operationId);

export function isTaken(
  state: Pick<TouchBoardState, "writings">,
  cardId: string,
  key: string,
): boolean {
  return state.writings.some(
    (item) => item.cardId === cardId && item.key === key,
  );
}

/** 保存されている文。画面案か部品が無くなっていれば null。 */
export function savedTouchText(
  state: Pick<TouchBoardState, "screens">,
  cardId: string,
  key: string,
): string | null {
  const screen = state.screens.find((item) => item.cardId === cardId);
  return screen ? readTouchText(screen.pages, key) : null;
}

/** 返事待ちの自分の操作（足したばかりの選択肢など）も重ねた文。書きかけは入れない。 */
export function shownTouchText(
  state: TouchBoardState,
  cardId: string,
  key: string,
): string | null {
  const pages = touchPagesOf({ ...state, drafts: [] }, cardId);
  return pages ? readTouchText(pages, key) : null;
}

/** 送って返事の無い、自分の文か。 */
function isOwnText(
  state: TouchBoardState,
  cardId: string,
  key: string,
  text: string,
): boolean {
  return (
    shownTouchText(state, cardId, key) === text ||
    state.pending.some(
      (edit) =>
        edit.cardId === cardId &&
        edit.ops.some(
          (op) => op.op === "set" && op.key === key && op.text === text,
        ),
    ) ||
    state.drafts.some(
      (draft) =>
        draft.cardId === cardId &&
        draft.key === key &&
        draft.sent.some((item) => item.text === text),
    )
  );
}

/** 届いた画面で変わった文のうち、自分が送った物でない文を覚える。 */
function rememberOthersTexts(
  state: TouchBoardState,
  screens: readonly TouchScreenState[],
): TouchBoardState["othersTexts"] {
  const found = screens.flatMap(({ cardId, pages }) => {
    const known = state.screens.find((item) => item.cardId === cardId);
    if (!known) return [];
    return pages
      .flatMap((page) => page.parts.flatMap(touchTextKeys))
      .flatMap((key): [string, string][] => {
        const text = readTouchText(pages, key);
        return text &&
          text !== readTouchText(known.pages, key) &&
          !isOwnText(state, cardId, key, text)
          ? [[`${cardId}:${key}`, text]]
          : [];
      });
  });
  return found.length > 0
    ? new Map([...state.othersTexts, ...found])
    : state.othersTexts;
}

export function receiveTouchMessage(
  state: TouchBoardState,
  message: ServerMessage,
): TouchBoardState {
  switch (message.type) {
    case "snapshot":
      // 入り直す前に送って返事の無い操作は、届いていれば snapshot に入っている。
      return rememberAiEdits(
        {
          ...state,
          othersTexts: rememberOthersTexts(state, message.touchScreens ?? []),
          screens: message.touchScreens ?? [],
          writings: message.touchWritings ?? [],
          pending: [],
          // 返事の来なかった「元に戻す」は履歴へ戻す。届いていれば、次に当てるときに飛ばされる（AI の直しは下で外す）。
          undo: [
            ...state.undo,
            ...state.pending.flatMap((edit) => edit.undone ?? []),
          ],
          // 返事の来なかった文は、届いていればそこから、届いていなければもとの文から続ける。
          drafts: state.drafts.map((draft) => {
            const saved = message.touchScreens?.find(
              (item) => item.cardId === draft.cardId,
            );
            const text = saved ? readTouchText(saved.pages, draft.key) : null;
            return {
              ...draft,
              base: draft.sent.some((item) => item.text === text)
                ? (text ?? draft.base)
                : draft.base,
              sent: [],
            };
          }),
        },
        message.cardRequests ?? [],
      );
    case "card-requests:updated":
      return rememberAiEdits(state, message.requests);
    case "touch-screen:updated": {
      const { screen, operationId } = message;
      const known = state.screens.find((item) => item.cardId === screen.cardId);
      const mine = !!operationId && state.sentIds.has(operationId);
      return {
        ...state,
        othersTexts:
          mine || (known && known.revision >= screen.revision)
            ? state.othersTexts
            : rememberOthersTexts(state, [screen]),
        screens: !known
          ? [...state.screens, screen]
          : known.revision >= screen.revision
            ? state.screens
            : state.screens.map((item) => (item === known ? screen : item)),
        pending: operationId
          ? without(state.pending, operationId)
          : state.pending,
        drafts: operationId
          ? state.drafts.map((draft) => {
              const at = draft.sent.findIndex(
                (item) => item.operationId === operationId,
              );
              return at < 0
                ? draft
                : {
                    ...draft,
                    base: draft.sent[at]?.text ?? draft.base,
                    sent: draft.sent.slice(at + 1),
                  };
            })
          : state.drafts,
      };
    }
    case "touch-screen:writings":
      return { ...state, writings: message.writings };
    case "error": {
      const { operationId } = message;
      if (!operationId) return state;
      const edit = state.pending.find(
        (item) => item.operationId === operationId,
      );
      if (edit)
        return {
          ...state,
          pending: without(state.pending, operationId),
          undo: edit.undone
            ? [...state.undo, edit.undone]
            : without(state.undo, operationId),
        };
      return {
        ...state,
        drafts: state.drafts.map((draft) =>
          draft.sent.some((item) => item.operationId === operationId)
            ? {
                ...draft,
                sent: [],
                // ほかの人が書いているだけなら、空いたときに送り直す。
                refused: !isTaken(state, draft.cardId, draft.key),
              }
            : draft,
        ),
      };
    }
    default:
      return state;
  }
}

/** 届いた形に、返事待ちの自分の操作と書きかけの文を重ねた今の画面。画面案の無いカードは null。 */
export function touchPagesOf(
  state: TouchBoardState,
  cardId: string,
): TouchPage[] | null {
  const screen = state.screens.find((item) => item.cardId === cardId);
  if (!screen) return null;
  const pages = state.pending
    .filter((edit) => edit.cardId === cardId)
    .reduce(
      (now, edit) => applyTouchOps(now, edit.ops)?.pages ?? now,
      screen.pages,
    );
  return state.drafts
    .filter((draft) => draft.cardId === cardId)
    .reduce(
      (now, { key, text }) =>
        applyTouchOp(now, { op: "set", key, text })?.pages ?? now,
      pages,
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
    sentIds: new Set(state.sentIds).add(edit.operationId),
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

function applicableOps(pages: readonly TouchPage[], ops: readonly TouchOp[]) {
  let now = [...pages];
  return ops.filter((op) => {
    const result = applyTouchOp(now, op);
    if (result) now = result.pages;
    return result !== null;
  });
}

/** 足した物を消して戻すと、中にあるほかの人の書いた文まで消えるか。 */
function erasesOthersText(
  state: TouchBoardState,
  { cardId, ops }: TouchEdit,
): boolean {
  const pages = touchPagesOf({ ...state, drafts: [] }, cardId) ?? [];
  const parts = pages.flatMap((page) => page.parts);
  return ops.some((op) => {
    if (op.op !== "remove" && op.op !== "remove-item") return false;
    return parts.flatMap(touchTextKeys).some((key) => {
      const text = state.othersTexts.get(`${cardId}:${key}`);
      return (
        text !== undefined &&
        touchOpBlocked(op, [key]) &&
        readTouchText(pages, key) === text
      );
    });
  });
}

/**
 * 次に元に戻す操作。ほかの人がその後に直した・消した物は戻せないので飛ばす。
 * ほかの人が書いている物は、書き終えるまで戻さない（null）。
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
    const ops = entry.partial
      ? applicableOps(pages, entry.ops)
      : applyTouchOps(pages, entry.ops) && !erasesOthersText(state, entry)
        ? entry.ops
        : [];
    if (ops.length === 0) continue;
    const taken = state.writings
      .filter((item) => item.cardId === cardId)
      .map((item) => item.key);
    return ops.some((op) => touchOpBlocked(op, taken))
      ? null
      : { entry: { ...entry, ops }, rest };
  }
}
