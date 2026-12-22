"use client";

import { type RefObject, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./demo-bar.module.css";

/**
 * 盤面の右下に浮かぶ「次へ」の分を、盤面の位置合わせ（全体を表示・ステップの始め）に空けてもらう箱。
 * ボタンはデモの帯が持つので、盤面の中には場所だけを置く。
 */
export function DemoNextReserve({
  boardRef,
}: {
  boardRef: RefObject<HTMLElement | null>;
}) {
  const [root, setRoot] = useState<Element | null>(null);
  // 盤面が作り直されても、今の盤面に置く。
  useLayoutEffect(() => {
    setRoot(
      boardRef.current?.querySelector('[data-testid="room-board-view-root"]') ??
        null,
    );
  });
  return root
    ? createPortal(
        <div
          aria-hidden="true"
          className={styles.reserve}
          data-board-fit-edge="bottom"
          data-board-fit-occupy="true"
          data-testid="demo-next-reserve"
        />,
        root,
      )
    : null;
}
