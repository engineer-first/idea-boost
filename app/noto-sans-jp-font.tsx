import { Noto_Sans_JP } from "next/font/google";

// Google Fonts の Noto Sans JP（可変、文字ごとに約 120 個のファイルに分かれる）。文言用の Noto
// （app/layout.tsx の notoSansSite）に無い文字だけをここで描く。@font-face が約 100 KB あるので、
// full-noto-font.tsx から別の chunk として読み、ログインしていない人の最初の表示を止めない。
const notoSans = Noto_Sans_JP({
  display: "swap",
  preload: false,
});

export default function NotoSansJpFont() {
  // 書体の名前は next/font が決めるので、ここから CSS 変数に渡す（app/globals.css の --font-body が使う）。
  return (
    <style>{`:root{--font-noto-sans-jp:${notoSans.style.fontFamily}}`}</style>
  );
}
