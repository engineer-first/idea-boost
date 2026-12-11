"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { afterPageLoad } from "@/lib/analytics/after-page-load";

const NotoSansJpFont = dynamic(() => import("./noto-sans-jp-font"));

/**
 * 文言に無い文字を描く Google Fonts の Noto Sans JP を読む。afterLoad のとき（公開ページを初めて開いた人）は
 * load の後に読み、最初の表示を止める CSS に入れない。ほかの画面では SSR で最初から読む。
 */
export function FullNotoFont({ afterLoad }: { afterLoad: boolean }) {
  const [ready, setReady] = useState(!afterLoad);
  useEffect(() => {
    if (afterLoad) afterPageLoad(document, window, () => setReady(true));
  }, [afterLoad]);
  return ready ? <NotoSansJpFont /> : null;
}
