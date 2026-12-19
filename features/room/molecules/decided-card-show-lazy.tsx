"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import type { DecidedCardShowProps } from "./decided-card-show";

const load = () => import("./decided-card-show");

// 読み込めなかったとき（通信の切れ目など）は、見せ場を飛ばして盤面へ進める。
function SkipShow({ onDone }: DecidedCardShowProps) {
  useEffect(() => onDone(), [onDone]);
  return null;
}

/** カードの見せ場。完了する時にしか要らないので、ルームの最初の読み込みに含めない。 */
export const LazyDecidedCardShow = dynamic<DecidedCardShowProps>(
  () =>
    load().then(
      (module) => module.DecidedCardShow,
      () => SkipShow,
    ),
  { ssr: false },
);

/** 完了の予告が出たら読んでおき、残り 0 になった瞬間に始められるようにする。 */
export function usePreloadDecidedCard(completing: boolean): void {
  useEffect(() => {
    if (completing) load().catch(() => {});
  }, [completing]);
}
