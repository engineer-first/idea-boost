"use client";

import { viewportOfHtmlCard } from "../logic/board-image-layout";

export type HtmlScreenFrameProps = {
  /** 画面の HTML を返す URL（在籍者だけが読め、BOARD_HTML_CSP が付く）。 */
  src: string;
  /** 描く枠の大きさ（板の座標か、画面の px）。縦横の比から描く窓の幅を決める。 */
  width: number;
  height: number;
  title: string;
  /** 大きく見るときだけ、中を動かせる（スクロール・押した見た目）。板の上では引きずる操作を奪わない。 */
  interactive?: boolean;
};

/**
 * 貼った画面の HTML を、そのまま描く（ADR 0066）。sandbox は allow-scripts だけで allow-same-origin を
 * 付けないので、中身はアプリと別の origin で動き、クッキー・保存域・親の画面に触れない。
 * 描く窓（スマホ 390・PC 1280 の幅）で組ませてから、枠の大きさへ縮めて見せる。拡大しても文字は粗くならない。
 */
export function HtmlScreenFrame({
  src,
  width,
  height,
  title,
  interactive = false,
}: HtmlScreenFrameProps) {
  const viewport = viewportOfHtmlCard({ width, height });
  const scale = width / viewport.width;
  return (
    <div
      className="relative overflow-hidden bg-background"
      style={{ width, height }}
    >
      <iframe
        src={src}
        title={title}
        sandbox="allow-scripts"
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
    </div>
  );
}
