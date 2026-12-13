"use client";

// 送った値（位置など）を、RoomDO から届くまで手元で板の値の代わりに見せる。
// 引きずって離した直後に、届く前の古い位置で一度描かれて元の位置へ戻って見える（ちらつく）のを防ぐ。
// 届いたら・ほかの人が別の値にしたら板の値に任せ、届かなければしばらくして捨てる。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** 送った値が届かない（受け付けられなかった）ときに、手元の値を捨てるまでの時間。 */
export const PENDING_VALUE_TTL_MS = 5000;

type Pending<V> = {
  /** 最初に送った時の板の値（板にまだ無ければ undefined）。 */
  from: V | undefined;
  /** 送った値の順。最後の値を見せる。 */
  sent: readonly V[];
  seq: number;
};

function matches<V>(
  a: V | undefined,
  b: V | undefined,
  same: (a: V, b: V) => boolean,
): boolean {
  if (a === undefined || b === undefined) return a === b;
  return same(a, b);
}

// 板の値 now を、送った順に照らす。送った値の返事なら、そこまでを届いた分として除いた残りを返す。
// 送る前の値（前の返事）ならそのまま、どれでもなければ（ほかの人が変えた）null を返す。
// 送る前の値を先に見る（関係ない描き直しで、まだ届いていない同じ値を届いた扱いにしない）。
function settle<V>(
  mine: Pending<V>,
  now: V | undefined,
  same: (a: V, b: V) => boolean,
): Pending<V> | null {
  if (matches(now, mine.from, same)) return mine;
  const arrived = mine.sent.findIndex((value) => matches(now, value, same));
  if (arrived < 0) return null;
  return { ...mine, from: now, sent: mine.sent.slice(arrived + 1) };
}

export function usePendingValues<V>(
  current: ReadonlyMap<string, V>,
  same: (a: V, b: V) => boolean,
) {
  const [pending, setPending] = useState<ReadonlyMap<string, Pending<V>>>(
    () => new Map(),
  );
  const latest = useRef({ current, same });
  latest.current = { current, same };
  const seqRef = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active) clearTimeout(timer);
      active.clear();
    };
  }, []);

  // 板の値が届いた・ほかの人が変えたら、手元の値を捨てる。
  useEffect(() => {
    setPending((now) => {
      if (now.size === 0) return now;
      let next: Map<string, Pending<V>> | null = null;
      for (const [key, mine] of now) {
        const left = settle(mine, current.get(key), same);
        if (left === mine) continue;
        next ??= new Map(now);
        if (left && left.sent.length > 0) next.set(key, left);
        else next.delete(key);
      }
      return next ?? now;
    });
  }, [current, same]);

  const hold = useCallback((entries: readonly (readonly [string, V])[]) => {
    if (entries.length === 0) return;
    const seq = ++seqRef.current;
    const board = latest.current.current;
    setPending((now) => {
      const next = new Map(now);
      for (const [key, value] of entries) {
        const mine = now.get(key);
        next.set(key, {
          from: mine ? mine.from : board.get(key),
          sent: [...(mine?.sent ?? []), value],
          seq,
        });
      }
      return next;
    });
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setPending((now) => {
        if (!entries.some(([key]) => now.get(key)?.seq === seq)) return now;
        const next = new Map(now);
        for (const [key] of entries)
          if (next.get(key)?.seq === seq) next.delete(key);
        return next;
      });
    }, PENDING_VALUE_TTL_MS);
    timers.current.add(timer);
  }, []);

  /** 板の値 now の代わりに見せる値。届く途中なら最後に送った値、そうでなければ now。 */
  const shownOf = useCallback(
    (key: string, now: V | undefined): V | undefined => {
      const mine = pending.get(key);
      const left = mine ? settle(mine, now, same) : null;
      return left && left.sent.length > 0 ? left.sent.at(-1) : now;
    },
    [pending, same],
  );

  return { pending, hold, shownOf };
}

type Point = { x: number; y: number };
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/**
 * 位置の並び（items）に、届く前の自分の移動を重ねる。板にまだ位置の無い物は make で足す。
 * 盤面の札（PRD・AI のカード・成果の札）を引きずって離した直後に、元の位置へ戻って見えないようにする。
 * keyOf・make は描くたびに変わらない関数を渡す（モジュールの関数など）。
 */
export function usePendingPositions<T extends Point>(
  items: readonly T[],
  keyOf: (item: T) => string,
  make: (key: string, point: Point) => T,
) {
  const board = useMemo(
    () =>
      new Map<string, Point>(
        items.map((item) => [keyOf(item), { x: item.x, y: item.y }]),
      ),
    [items, keyOf],
  );
  const { pending, hold, shownOf } = usePendingValues(board, samePoint);
  const shown = useMemo(() => {
    if (pending.size === 0) return items;
    const next = items.map((item) => {
      const key = keyOf(item);
      const point = shownOf(key, board.get(key));
      return point && !samePoint(point, item) ? { ...item, ...point } : item;
    });
    for (const key of pending.keys()) {
      if (board.has(key)) continue;
      const point = shownOf(key, undefined);
      if (point) next.push(make(key, point));
    }
    return next;
  }, [items, keyOf, make, board, pending, shownOf]);
  const holdPosition = useCallback(
    (key: string, x: number, y: number) => hold([[key, { x, y }]]),
    [hold],
  );
  return { items: shown, hold: holdPosition };
}
