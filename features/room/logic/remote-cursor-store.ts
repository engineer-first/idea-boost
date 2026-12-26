"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { createPeerMotion } from "@/features/notes";
import {
  CURSOR_IDLE_AFTER_MS,
  isRemoteCursorIdle,
  type RemoteCursorPresence,
  type RenderedRemoteCursorPresence,
} from "./cursor-presence";

/** ほかの人のカーソル。購読した部品だけが描き直す。 */
export type RemoteCursorStore = {
  get(): RenderedRemoteCursorPresence[];
  subscribe(listener: () => void): () => void;
};

const EMPTY: RenderedRemoteCursorPresence[] = [];

function sameCursors(
  previous: readonly RemoteCursorPresence[],
  next: readonly RemoteCursorPresence[],
): boolean {
  return (
    previous.length === next.length &&
    previous.every((cursor, index) => cursor === next[index])
  );
}

export function createRemoteCursorStore() {
  let cursors: RemoteCursorPresence[] = [];
  let rendered: RenderedRemoteCursorPresence[] = EMPTY;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const render = (now: number) =>
    cursors.length === 0
      ? EMPTY
      : cursors.map((cursor) => ({
          ...cursor,
          isIdle: isRemoteCursorIdle(cursor, now),
        }));
  return {
    get: () => rendered,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    cursors: () => cursors,
    /** まだ動いている表示のカーソルが、次に止まった表示へ変わる時刻。無ければ null。 */
    nextIdleAt(): number | null {
      let next: number | null = null;
      for (const cursor of rendered) {
        if (cursor.isIdle) continue;
        const at = cursor.lastSeenAt + CURSOR_IDLE_AFTER_MS;
        if (next === null || at < next) next = at;
      }
      return next;
    },
    /** 受信したカーソルの一覧に置き換える。中身が同じなら知らせない。 */
    set(next: RemoteCursorPresence[], now: number) {
      if (sameCursors(cursors, next)) return;
      cursors = next;
      rendered = render(now);
      notify();
    },
    /** 止まったカーソルの表示（isIdle）が変わったときだけ知らせる。 */
    refreshIdle(now: number) {
      const next = render(now);
      if (
        next.every((cursor, index) => cursor.isIdle === rendered[index]?.isIdle)
      )
        return;
      rendered = next;
      notify();
    },
  } satisfies RemoteCursorStore & Record<string, unknown>;
}

function createCursorMotion() {
  let count = 0;
  let listener = () => {};
  const motion = createPeerMotion(() => {
    count += 1;
    listener();
  });
  return {
    motion,
    frames: () => count,
    subscribe(next: () => void) {
      listener = next;
      return () => {
        listener = () => {};
      };
    },
  };
}

/**
 * カーソルを描く部品で読む。届いた位置から毎コマつないで見せる。盤面の座標でつなぐので、盤面を動かす・
 * 拡大するときはカーソルも同じコマで付いていく。購読した部品だけが描き直す。
 * ストアが無いとき（stories・テスト）は fallback を使う。
 */
export function useSmoothCursors(
  store: RemoteCursorStore | undefined,
  fallback: RenderedRemoteCursorPresence[],
): RenderedRemoteCursorPresence[] {
  const [{ motion, subscribe, frames }] = useState(createCursorMotion);
  // コマの中ですぐ描く。useState だと次のコマに回り、掴んでいる付箋より遅れて見える。
  useSyncExternalStore(subscribe, frames, frames);
  const get = () => store?.get() ?? fallback;
  const subscribeCursors = useCallback(
    (listener: () => void) =>
      store?.subscribe(() => {
        // 描くのを待たず、届いたその時に渡す。待つと、付箋と届いた時刻がずれて離れて見える。
        motion.aim(positionsOf(store.get()));
        listener();
      }) ?? (() => {}),
    [store, motion],
  );
  const cursors = useSyncExternalStore(subscribeCursors, get, get);
  useLayoutEffect(() => {
    motion.aim(positionsOf(cursors));
  }, [cursors, motion]);
  useEffect(() => () => motion.stop(), [motion]);
  return cursors.map((cursor) => {
    const position = motion.position(cursor.userId);
    return position ? { ...cursor, x: position.x, y: position.y } : cursor;
  });
}

function positionsOf(cursors: readonly RenderedRemoteCursorPresence[]) {
  return new Map(cursors.map((cursor) => [cursor.userId, cursor]));
}

/**
 * ほかの人が掴んでいる付箋の id。掴む・離すが変わったときだけ描き直すよう、
 * 並べた文字列で比べる（カーソルの位置が動くだけでは描き直さない）。
 */
export function usePeerDraggingNoteIds(
  store: RemoteCursorStore | undefined,
  fallback: RenderedRemoteCursorPresence[],
): ReadonlySet<string> {
  const subscribe = useCallback(
    (listener: () => void) => store?.subscribe(listener) ?? (() => {}),
    [store],
  );
  const key = useSyncExternalStore(
    subscribe,
    () => draggingKey(store?.get() ?? fallback),
    () => draggingKey(store?.get() ?? fallback),
  );
  return useMemo(() => new Set(key === "" ? [] : key.split(",")), [key]);
}

function draggingKey(cursors: readonly RenderedRemoteCursorPresence[]): string {
  return cursors
    .flatMap((cursor) => (cursor.draggingNoteId ? [cursor.draggingNoteId] : []))
    .sort()
    .join(",");
}
