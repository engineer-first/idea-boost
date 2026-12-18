"use client";

import { useState } from "react";
import { viewportOfHtmlCard } from "../logic/board-image-layout";

export type HtmlScreenFrameProps = {
  /** 画面の HTML を返す URL（在籍者だけが読め、BOARD_HTML_CSP が付く）。 */
  src: string;
  /** 描く枠の大きさ（板の座標か、画面の px）。縦横の比から描く窓の幅を決める。 */
  width: number;
  height: number;
  /** 描く窓の幅（HTML から決めた物）。無ければカードの縦横の比から決める。 */
  viewportWidth?: number;
  title: string;
  /** 大きく見るときだけ、中を動かせる（スクロール・押した見た目）。板の上では引きずる操作を奪わない。 */
  interactive?: boolean;
};

/**
 * 貼った画面の HTML を、そのまま描く（ADR 0066）。sandbox は空（スクリプトも allow-same-origin も無し）で、
 * 中身はアプリと別の origin で、スクリプトを動かさずに描く。見た目は貼った人のタブで焼き固めてある。
 * 描く窓（スマホ 390・PC 1280 の幅）で組ませてから、枠の大きさへ縮めて見せる。拡大しても文字は粗くならない。
 * 中身が自分の枠を別のページへ移したら（2 度目の読み込み）、描くのをやめる。
 */
export function HtmlScreenFrame({
  src,
  width,
  height,
  viewportWidth,
  title,
  interactive = false,
}: HtmlScreenFrameProps) {
  const [loads, setLoads] = useState(0);
  const viewport = viewportOfHtmlCard({ width, height }, viewportWidth);
  const scale = width / viewport.width;
  return (
    <div
      className="relative overflow-hidden bg-background"
      style={{ width, height }}
    >
      {loads > 1 ? null : (
        <iframe
          src={src}
          title={title}
          sandbox=""
          onLoad={() => setLoads((count) => count + 1)}
          referrerPolicy="no-referrer"
          loading="lazy"
          tabIndex={interactive ? 0 : -1}
          aria-hidden={interactive ? undefined : true}
          className={`absolute top-0 left-0 origin-top-left border-0 ${
            interactive ? "" : "pointer-events-none"
          }`}
          style={{
            width: viewport.width,
            height: viewport.height,
            transform: `scale(${scale})`,
          }}
        />
      )}
    </div>
  );
}
