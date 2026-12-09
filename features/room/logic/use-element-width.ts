"use client";

import { useLayoutEffect, useState } from "react";

// 要素の幅を見張る。要素は付け直されることがある（描かない間がある）ので、ref ではなく
// 要素そのものを受け取り、変わったら見張り直す。描く前に測り、最初の 1 フレームから合わせる。
export function useElementWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element) {
      setWidth(0);
      return;
    }
    const update = () => setWidth(element.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return width;
}
