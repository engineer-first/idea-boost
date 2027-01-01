import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { AppMessages } from "@/app/app-messages";
import { FONTS_READY_STORAGE_KEY } from "@/app/fonts-ready";
import { FullNotoFont } from "@/app/full-noto-font";
import { LoggedInShell } from "@/app/logged-in-shell";
import { Toaster } from "@/components/ui/sonner";
import {
  DOCUMENT_LANG_HEADER,
  readDocumentLang,
} from "@/contracts/document-lang";
import { loadDisplayName, startGoogleAccountLink } from "@/features/auth";
import { SITE_ORIGIN } from "@/features/landing";
import { toPublicMessages } from "@/lib/i18n/public-messages";
import { getCurrentUser } from "@/lib/session/current-user";
import "./globals.css";

// 画面の文言に使う文字だけの Noto Sans JP（npm run gen:site-font で作る）。公開ページはこれ 1 本で描ける。
// 付箋の本文など、ここに無い文字は次に並べた Google Fonts の Noto Sans JP（文字ごとに分かれたファイル、FullNotoFont）で描く。
// どちらも同じ版の Noto Sans JP なので、混ざっても見た目は変わらない（app/globals.css の --font-sans）。
const notoSansSite = localFont({
  src: "./fonts/noto-sans-jp-site.woff2",
  variable: "--font-noto-sans-jp-site",
  weight: "100 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

const geistMono = Geist_Mono({
  preload: false,
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// 検索に出すのは LP と解説ページ（/guides）と利用規約（/terms）とセキュリティ（/security）だけ。ほかの画面は既定で noindex にし、
// LP の説明文も引き継がない（#993）。検索に出す画面は各自の metadata で index を許可する。
export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  applicationName: "Idea Boost",
  title: "Idea Boost",
  robots: { index: false, follow: true },
};

// 公開ページを初めて開いた人は、Noto を読み込み（load）の後に使い始める。最初の表示の前に
// フォント（数百 KB）を取りに行くと、スマホでは最初の表示が遅れるため。それまでは同じ大きさに
// 合わせた代わりの書体で描く（app/globals.css）。一度読み終えた人は端末に残っているので最初から使う。
const FONTS_DEFERRED_CLASS = "fonts-deferred";
const FONTS_AFTER_LOAD_SCRIPT = `(()=>{const d=document.documentElement,k="${FONTS_READY_STORAGE_KEY}",r=()=>d.classList.remove("${FONTS_DEFERRED_CLASS}");try{if(localStorage.getItem(k)){r();return}}catch{}addEventListener("load",()=>{r();requestAnimationFrame(()=>document.fonts.ready.then(()=>{try{localStorage.setItem(k,"1")}catch{}}))},{once:true})})()`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // ログイン済みなら共通ヘッダーを出す（login 等は user=null なので非表示）。
  const [user, locale, messages, requestHeaders] = await Promise.all([
    getCurrentUser(),
    getLocale(),
    getMessages(),
    headers(),
  ]);
  // 公開ページは URL の言語を lang にする（アプリの Worker が渡す）。ほかはブラウザの言語。
  const pageLang = readDocumentLang(requestHeaders.get(DOCUMENT_LANG_HEADER));
  const documentLang = pageLang ?? locale;
  const displayName = user ? await loadDisplayName(user.sub) : null;
  // ログインしていない人の公開ページは、最初の表示に要る物だけを載せる（文言は一部、フォントは load の後）。
  const publicPage = !user && pageLang !== null;

  return (
    <html
      lang={documentLang}
      className={`${notoSansSite.variable} ${geistMono.variable} ${publicPage ? FONTS_DEFERRED_CLASS : ""} h-full overflow-hidden antialiased print:h-auto print:overflow-visible`}
      // 読み込みの後に head のスクリプトが fonts-deferred を外すため（React は html の class を直さない）。
      suppressHydrationWarning
    >
      {publicPage ? (
        <head>
          {/* 固定の文字列で、利用者の入力を含まない。React は script の中身を逃がさずに出す。 */}
          <script>{FONTS_AFTER_LOAD_SCRIPT}</script>
          {/* JavaScript が動かない端末では、最初から Noto を使う。 */}
          <noscript>
            <style>{`:root.${FONTS_DEFERRED_CLASS}{--font-body:var(--font-noto-sans-jp-site),var(--font-noto-sans-jp,"IB Noto Sans JP Fallback",ui-sans-serif,system-ui,sans-serif)}`}</style>
          </noscript>
        </head>
      ) : null}
      <body className="flex h-full flex-col overflow-hidden print:block print:h-auto print:overflow-visible">
        <NextIntlClientProvider
          locale={locale}
          messages={publicPage ? toPublicMessages(messages) : messages}
        >
          <AppMessages>
            {user ? (
              <LoggedInShell
                principal={user.sub}
                signIn={
                  user.kind === "guest" ? startGoogleAccountLink : undefined
                }
                header={{
                  currentUserId: user.sub,
                  sessionKind: user.kind,
                  userName: displayName?.ok ? (displayName.name ?? "") : "",
                }}
              >
                {children}
              </LoggedInShell>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
                {children}
              </div>
            )}
            <Toaster />
            {/* @font-face だけで約 100 KB あり、最初の表示を止める CSS になる。まだ端末に残っていない人が多い、
                ログイン前の画面（公開ページ・ログイン・招待）では load の後に読む。 */}
            <FullNotoFont afterLoad={!user} />
          </AppMessages>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
