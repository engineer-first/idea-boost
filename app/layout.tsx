import type { Metadata } from "next";
import { Geist_Mono, Noto_Sans_JP } from "next/font/google";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { AppHeader } from "@/app/app-header";
import { Toaster } from "@/components/ui/sonner";
import {
  DOCUMENT_LANG_HEADER,
  readDocumentLang,
} from "@/contracts/document-lang";
import { AiConnectProvider } from "@/features/ai-connect";
import { loadDisplayName, startGoogleAccountLink } from "@/features/auth";
import { SITE_ORIGIN } from "@/features/landing";
import { getCurrentUser } from "@/lib/session/current-user";
import "./globals.css";

const notoSans = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  display: "swap",
  preload: false,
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
  const documentLang =
    readDocumentLang(requestHeaders.get(DOCUMENT_LANG_HEADER)) ?? locale;
  const displayName = user ? await loadDisplayName(user.sub) : null;

  return (
    <html
      lang={documentLang}
      className={`${notoSans.variable} ${geistMono.variable} h-full overflow-hidden antialiased print:h-auto print:overflow-visible`}
    >
      <body className="flex h-full flex-col overflow-hidden print:block print:h-auto print:overflow-visible">
        <NextIntlClientProvider locale={locale} messages={messages}>
          {user ? (
            // 「自分の AI をつなぐ」は、ログインした人のどの画面からも同じダイアログを開く。
            // ゲストは Google でログインしてからつなぎ、ログイン後は開いた画面へ戻る。
            <AiConnectProvider
              principal={user.sub}
              signIn={
                user.kind === "guest" ? startGoogleAccountLink : undefined
              }
            >
              <AppHeader
                currentUserId={user.sub}
                sessionKind={user.kind}
                userName={displayName?.ok ? (displayName.name ?? "") : ""}
              />
              {/* ヘッダー以外の領域。画面全体のスクロールは禁止し、必要なら各ページ内で制御する */}
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
                {children}
              </div>
            </AiConnectProvider>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
              {children}
            </div>
          )}
          <Toaster />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
