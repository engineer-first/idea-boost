"use client";

import { useInsertionEffect, useRef } from "react";

/**
 * 盤面の付箋カードを描き直すかの比較。値の入れ物（配列・オブジェクト）は毎回作り直されても
 * 中身が同じなら同じとみなす。関数は useStableHandlers で同じものを渡すので、そのまま比べる。
 */
export function arePropsShallowEqual(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
): boolean {
  return equalValues(previous, next, 3);
}

function equalValues(a: unknown, b: unknown, depth: number): boolean {
  if (Object.is(a, b)) return true;
  if (depth <= 0 || typeof a !== "object" || typeof b !== "object")
    return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
      return false;
    return a.every((item, index) => equalValues(item, b[index], depth - 1));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(b, key) &&
      equalValues(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
        depth - 1,
      ),
  );
}

function isPlainObject(value: object): boolean {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

type Handler = (...args: never[]) => unknown;
export type StableHandlerFactory = {
  <T extends Handler>(key: string, handler: T): T;
  <T extends Handler>(key: string, handler: T | undefined): T | undefined;
};

/**
 * 描き直しのたびに作り直される関数を、名前ごとに同じ関数として渡す。呼ばれると、
 * 最後に描いたときの関数へ届ける。描き直しを省いた部品からも、古い関数を呼ばない。
 */
export function useStableHandlers(): StableHandlerFactory {
  const latestRef = useRef(new Map<string, Handler>());
  const wrappersRef = useRef(new Map<string, Handler>());
  const next = new Map<string, Handler>();
  // 子の layout effect より前に入れ替え、画面に出た後の呼び出しは最新の関数へ届ける。
  useInsertionEffect(() => {
    latestRef.current = next;
  });
  return (<T extends Handler>(key: string, handler: T | undefined) => {
    if (!handler) return undefined;
    next.set(key, handler);
    let wrapper = wrappersRef.current.get(key);
    if (!wrapper) {
      wrapper = (...args: never[]) => latestRef.current.get(key)?.(...args);
      wrappersRef.current.set(key, wrapper);
    }
    return wrapper as T;
  }) as StableHandlerFactory;
}
