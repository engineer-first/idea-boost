"use client";

import dynamic from "next/dynamic";
import { Suspense, useEffect, useState } from "react";
import { afterPageLoad } from "@/lib/analytics/after-page-load";
import { FONTS_READY_STORAGE_KEY } from "./fonts-ready";

const NotoSansJpFont = dynamic(() => import("./noto-sans-jp-font"));

function fontsCached(): boolean {
  try {
    return localStorage.getItem(FONTS_READY_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 文言に無い文字を描く Google Fonts の Noto Sans JP を読む。afterLoad のとき（公開ページを初めて開いた人）は
 * load の後に読み、最初の表示を止める CSS に入れない。ほかの画面と、一度読み終えた人には最初から読む。
 * JS が動かない端末では読まない（公開ページは文言用の Noto だけで描ける）。
 */
export function FullNotoFont({ afterLoad }: { afterLoad: boolean }) {
  const [ready, setReady] = useState(!afterLoad);
  useEffect(() => {
    if (!afterLoad) return;
    if (fontsCached()) {
      setReady(true);
      return;
    }
    return afterPageLoad(document, window, () => setReady(true));
  }, [afterLoad]);
  return ready ? (
    // chunk を取りに行く間、ほかの画面を止めないよう、ここで待つ。
    <Suspense fallback={null}>
      <NotoSansJpFont />
    </Suspense>
  ) : null;
}
