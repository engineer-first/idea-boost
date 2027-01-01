"use client";

import dynamic from "next/dynamic";
import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { afterPageLoad } from "@/lib/analytics/after-page-load";
import { FONTS_DEFERRED_CLASS, FONTS_READY_STORAGE_KEY } from "./fonts-ready";

const NotoSansJpFont = dynamic(() => import("./noto-sans-jp-font"));

function fontsCached(): boolean {
  try {
    return localStorage.getItem(FONTS_READY_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 文言に無い文字を描く Google Fonts の Noto Sans JP を読む。afterLoad のとき（ログインしていない人）は
 * load の後に読み、最初の表示を止める CSS に入れない。公開ページで一度読み終えた人には、JS が動きしだい読む。ログインした人には最初から読む。
 * JS が動かない端末では読まない（ログイン前の画面は文言用の Noto だけで描ける）。
 */
export function FullNotoFont({ afterLoad }: { afterLoad: boolean }) {
  const [ready, setReady] = useState(!afterLoad);
  // load の前にログインしたら、待たずに読む。読み始めた後は、ログアウトしても外さない。
  if (!afterLoad && !ready) setReady(true);
  useEffect(() => {
    if (!afterLoad) return;
    if (fontsCached()) {
      setReady(true);
      return;
    }
    return afterPageLoad(document, window, () => setReady(true));
  }, [afterLoad]);
  // 読み直さずに公開ページへ移ると（ゲストのログアウトなど）、layout が「load まで代わりの書体で描く」印を
  // html に付け直す。外すスクリプトはもう動かないので、描くたびに、load が済んでいれば表示の前に、まだなら load で外す。
  useLayoutEffect(() =>
    afterPageLoad(document, window, () =>
      document.documentElement.classList.remove(FONTS_DEFERRED_CLASS),
    ),
  );
  return ready ? (
    // chunk を取りに行く間、ほかの画面を止めないよう、ここで待つ。
    <Suspense fallback={null}>
      <NotoSansJpFont />
    </Suspense>
  ) : null;
}
