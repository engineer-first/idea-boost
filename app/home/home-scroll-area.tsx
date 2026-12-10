"use client";

import { type ReactNode, useEffect, useRef } from "react";
import {
  readHomeReturnState,
  saveHomeReturnState,
} from "@/lib/room-client/home-return-state";

export type HomeScrollAreaProps = {
  className?: string;
  children: ReactNode;
};

// ホームはこの枠の中でスクロールする（ページ全体ではないので、ブラウザは位置を戻さない）。
// 位置をタブの控えに残し、「自分でカスタム」の画面などから戻ったとき離れた所から見せる。
export function HomeScrollArea({ className, children }: HomeScrollAreaProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = ref.current;
    const top = readHomeReturnState().scrollTop;
    if (!area || !top) return;
    // 開いていたカスタマイズは描画の後に開くので、伸びた後で位置を戻す。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        area.scrollTop = top;
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div
      ref={ref}
      className={className}
      data-testid="home-view"
      onScroll={(event) =>
        saveHomeReturnState({ scrollTop: event.currentTarget.scrollTop })
      }
    >
      {children}
    </div>
  );
}
