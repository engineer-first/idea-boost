"use client";

import { useEffect, useState } from "react";

// 元の成果の返事が遅くても、この時間で盤面を見せる。
const OPENING_LIMIT_MS = 5_000;

export type OutcomeBoardOpeningOptions = {
  /** 成果の続きの盤面として入ったか（入った時だけ見る）。 */
  expected: boolean;
  /** ルームの中身と元の成果を読み終え、最初に見せる位置が決まったか。 */
  settled: boolean;
  /** 接続できない・切れたとき。知らせを隠さないよう、待たずに盤面を見せる。 */
  interrupted: boolean;
};

/**
 * 成果の続きの盤面に入った直後、位置が決まるまで true。決まる前の盤面を見せると、
 * 札がずれた位置に出てから中央へ動いて見える。一度見せたら、もう隠さない。
 */
export function useOutcomeBoardOpening({
  expected,
  settled,
  interrupted,
}: OutcomeBoardOpeningOptions): boolean {
  const [opening, setOpening] = useState(expected);
  const done = settled || interrupted;
  // 位置合わせも effect で行うので、同じ回にそろえて外す。先に外すと、ずれた盤面が一瞬見える。
  useEffect(() => {
    if (!opening) return;
    if (done) {
      setOpening(false);
      return;
    }
    const timer = setTimeout(() => setOpening(false), OPENING_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [opening, done]);
  return opening;
}
