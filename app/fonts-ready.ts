// 文言用の Noto を一度読み終えた端末に残す印（localStorage のキー）。
// 印がある人は端末にフォントが残っているので、公開ページでも最初から Noto を使う（app/layout.tsx）。
export const FONTS_READY_STORAGE_KEY = "ib-fonts-ready";

// 読み込み（load）が終わるまで、Noto の代わりの書体で描く印（html の class。app/globals.css）。
export const FONTS_DEFERRED_CLASS = "fonts-deferred";
