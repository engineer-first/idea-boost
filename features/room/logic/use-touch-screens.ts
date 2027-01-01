"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { TouchPage } from "@/contracts/touch-screen";
import {
  applyTouchOps,
  TOUCH_WRITING_MS,
  TOUCH_WRITING_RENEW_MS,
  type TouchOp,
} from "@/contracts/touch-screen-ops";
import {
  addTouchEdit,
  EMPTY_TOUCH_BOARD,
  isTaken,
  nextTouchUndo,
  receiveTouchMessage,
  rememberTouchUndo,
  savedTouchText,
  shownTouchText,
  type TouchBoardState,
  type TouchDraft,
  type TouchEdit,
  touchPagesOf,
} from "./touch-screen-state";

/** 打つ手を止めてから送るまで。1 文字ごとには送らない。 */
export const TOUCH_WRITE_DELAY_MS = 400;
/** 欄にいても、打つ手がこの長さ止まったら書いている印を外す（席を立った人が文をふさがないように）。 */
export const TOUCH_IDLE_MS = 30_000;

/** 触れる画面案 1 枚を見せて直すための口。 */
export type TouchScreenControls = {
  /** 書きかけの文も入った、今の画面。 */
  pages: TouchPage[];
  /** 保存を断られた文を除いた、みんなの画面。企画書に入れるときに使う。 */
  sharedPages: () => TouchPage[];
  /** ほかの人が今書いている文の鍵。 */
  writing: readonly string[];
  /** 書いている間に変わったなどで保存されず、本人が選ぶのを待つ文の鍵。 */
  refused: readonly string[];
  canUndo: boolean;
  /** 部品を消す・並べる・足す。1 回ごとに元に戻せる。送れなかったら false。 */
  edit: (ops: TouchOp[]) => boolean;
  /** 欄に入った。ほかの人に知らせる。 */
  focusText: (key: string) => void;
  /** 書きかけの文を持つ。手を止めると送る。変換中は composing を渡し、送らない。 */
  typeText: (key: string, text: string, composing: boolean) => void;
  /** 欄を離れた。残りを送り、書く前の文へ 1 回で戻せるようにする。 */
  blurText: (key: string) => void;
  /** 保存されなかった文を、それでも入れる（mine）か、今の文に戻すか。 */
  resolveText: (key: string, mine: boolean) => void;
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
  const link = useRef({ connected, send });
  link.current = { connected, send };
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  // 今いる欄と、ほかの人に知らせている印。
  const focus = useRef<{ cardId: string; key: string } | null>(null);
  const mark = useRef<{
    renew: ReturnType<typeof setInterval>;
    typedAt: number;
  } | null>(null);
  const update = useCallback((next: TouchBoardState) => {
    if (next === latest.current) return;
    latest.current = next;
    setState(next);
  }, []);

  const releaseMark = useCallback(() => {
    if (!mark.current) return;
    clearInterval(mark.current.renew);
    mark.current = null;
    link.current.send({ type: "touch-screen:writing", writing: null });
  }, []);
  const holdMark = useCallback(() => {
    const writing = focus.current;
    if (
      !writing ||
      !link.current.connected ||
      isTaken(latest.current, writing.cardId, writing.key)
    )
      return;
    if (mark.current) {
      mark.current.typedAt = Date.now();
      return;
    }
    const tell = () =>
      link.current.send({ type: "touch-screen:writing", writing });
    tell();
    mark.current = {
      typedAt: Date.now(),
      renew: setInterval(() => {
        if (Date.now() - (mark.current?.typedAt ?? 0) >= TOUCH_IDLE_MS)
          releaseMark();
        else tell();
      }, TOUCH_WRITING_RENEW_MS),
    };
  }, [releaseMark]);

  /** 書きかけの文を、送れる物は送り、保存された物は片付ける。 */
  const settle = useCallback(() => {
    let next = latest.current;
    const drafts: TouchDraft[] = [];
    for (const draft of next.drafts) {
      const { cardId, key, text } = draft;
      const saved = savedTouchText(next, cardId, key);
      if (saved === null) {
        // 足したばかりの選択肢は返事を待つ。部品ごと消えた文は、入れる所が無い。
        if (shownTouchText(next, cardId, key) !== null) drafts.push(draft);
        continue;
      }
      const idle = draft.sent.length === 0;
      if (idle && saved === text) {
        if (draft.focused) drafts.push({ ...draft, base: saved });
        else if (draft.before !== text)
          next = rememberTouchUndo(next, {
            operationId: crypto.randomUUID(),
            cardId,
            ops: [{ op: "set", key, text: draft.before, was: text }],
          });
        continue;
      }
      // 送る物が無く、ほかの人がその後に直した。新しい文を見せる。
      if (idle && text === draft.base) continue;
      const from = draft.sent.at(-1)?.text ?? draft.base;
      if (
        !link.current.connected ||
        draft.typing ||
        draft.refused ||
        from === text ||
        isTaken(next, cardId, key)
      ) {
        drafts.push(draft);
        continue;
      }
      // 離れている間にほかの人が直した文は、黙って上書きしない。
      if (idle && saved !== draft.base) {
        drafts.push({ ...draft, refused: true });
        continue;
      }
      const operationId = crypto.randomUUID();
      const sent = link.current.send({
        type: "touch-screen:edit",
        operationId,
        cardId,
        ops: [{ op: "set", key, text, was: from }],
      });
      if (sent)
        next = { ...next, sentIds: new Set(next.sentIds).add(operationId) };
      drafts.push(
        sent
          ? { ...draft, sent: [...draft.sent, { operationId, text }] }
          : draft,
      );
    }
    if (
      next !== latest.current ||
      drafts.length !== next.drafts.length ||
      drafts.some((draft, index) => draft !== next.drafts[index])
    )
      update({ ...next, drafts });
  }, [update]);

  const changeDraft = useCallback(
    (cardId: string, key: string, change: Partial<TouchDraft>) =>
      update({
        ...latest.current,
        drafts: latest.current.drafts.map((draft) =>
          draft.cardId === cardId && draft.key === key
            ? { ...draft, ...change }
            : draft,
        ),
      }),
    [update],
  );

  // つながり直したら（snapshot を受けた後に connected になる）、欄にいれば知らせ直し、書きかけを送る。
  // 切れたら、送り直しの時計だけ止める。
  useEffect(() => {
    if (connected) {
      holdMark();
      settle();
      return;
    }
    clearInterval(mark.current?.renew);
    mark.current = null;
  }, [connected, holdMark, settle]);
  useEffect(
    () => () => {
      clearTimeout(typing.current);
      clearInterval(mark.current?.renew);
    },
    [],
  );

  // 書いている印は、書いている間くり返し届く。途切れたら（端末が眠ったなど）こちらで外す。
  const { writings } = state;
  useEffect(() => {
    if (writings.length === 0) return;
    const timer = setTimeout(() => {
      update({ ...latest.current, writings: [] });
      settle();
    }, TOUCH_WRITING_MS);
    return () => clearTimeout(timer);
  }, [writings, update, settle]);

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      const next = receiveTouchMessage(latest.current, message);
      if (next !== latest.current) {
        update(next);
        settle();
      }
      return (
        message.type === "touch-screen:updated" ||
        message.type === "touch-screen:writings"
      );
    },
    [update, settle],
  );

  const submit = useCallback(
    (cardId: string, ops: TouchOp[], undone?: TouchEdit): boolean => {
      const pages = touchPagesOf(latest.current, cardId);
      const result = pages ? applyTouchOps(pages, ops) : null;
      if (!link.current.connected || !result) return false;
      // AI の直しを戻すときは依頼の ID で送る。サーバーが戻し済みと分かり、読み直した後にもう一度戻せる物にしない。
      const operationId = undone?.partial
        ? undone.operationId
        : crypto.randomUUID();
      if (
        !link.current.send({
          type: "touch-screen:edit",
          operationId,
          cardId,
          ops,
        })
      )
        return false;
      update(
        addTouchEdit(
          latest.current,
          { operationId, cardId, ops, ...(undone ? { undone } : {}) },
          undone ? null : result.undo,
        ),
      );
      return true;
    },
    [update],
  );

  const controlsOf = useCallback(
    (cardId: string): TouchScreenControls | null => {
      const pages = touchPagesOf(state, cardId);
      if (!pages) return null;
      return {
        pages,
        sharedPages: () =>
          touchPagesOf(
            {
              ...latest.current,
              drafts: latest.current.drafts.filter((draft) => !draft.refused),
            },
            cardId,
          ) ?? pages,
        writing: state.writings
          .filter((item) => item.cardId === cardId)
          .map((item) => item.key),
        refused: state.drafts
          .filter((draft) => draft.cardId === cardId && draft.refused)
          .map((draft) => draft.key),
        canUndo: connected && nextTouchUndo(state, cardId) !== null,
        edit: (ops) => submit(cardId, ops),
        focusText: (key) => {
          focus.current = { cardId, key };
          changeDraft(cardId, key, { focused: true });
          holdMark();
        },
        typeText: (key, text, composing) => {
          const saved = shownTouchText(latest.current, cardId, key);
          if (saved === null) return;
          focus.current = { cardId, key };
          holdMark();
          const known = latest.current.drafts.some(
            (draft) => draft.cardId === cardId && draft.key === key,
          );
          if (known) changeDraft(cardId, key, { text, typing: true });
          else
            update({
              ...latest.current,
              drafts: [
                ...latest.current.drafts,
                {
                  cardId,
                  key,
                  text,
                  before: saved,
                  base: saved,
                  sent: [],
                  focused: true,
                  typing: true,
                  refused: false,
                },
              ],
            });
          clearTimeout(typing.current);
          if (!composing)
            typing.current = setTimeout(() => {
              changeDraft(cardId, key, { typing: false });
              settle();
            }, TOUCH_WRITE_DELAY_MS);
        },
        blurText: (key) => {
          if (focus.current?.cardId !== cardId || focus.current.key !== key)
            return;
          clearTimeout(typing.current);
          changeDraft(cardId, key, { focused: false, typing: false });
          // 印を外す前に送る。先に外すと、ほかの人が書き始めて断られる。
          settle();
          focus.current = null;
          releaseMark();
        },
        resolveText: (key, mine) => {
          const saved = savedTouchText(latest.current, cardId, key);
          if (saved === null) return;
          changeDraft(
            cardId,
            key,
            mine
              ? { before: saved, base: saved, sent: [], refused: false }
              : { text: saved, before: saved, sent: [], refused: false },
          );
          settle();
        },
        undo: () => {
          const next = nextTouchUndo(latest.current, cardId);
          if (!next || !submit(cardId, next.entry.ops, next.entry)) return;
          update({ ...latest.current, undo: next.rest });
        },
      };
    },
    [
      state,
      connected,
      submit,
      update,
      changeDraft,
      settle,
      holdMark,
      releaseMark,
    ],
  );
  const cardIds = useMemo(
    () => new Set(state.screens.map((screen) => screen.cardId)),
    [state.screens],
  );
  return { cardIds, controlsOf, applyMessage };
}
