"use client";

import dynamic from "next/dynamic";
import type { ComponentProps, ReactNode } from "react";

// ログインした人の画面の外枠（共通ヘッダーと「自分の AI をつなぐ」）。
// 中身は別の chunk にし、描画したときだけ読み込む。root layout から静的に読み込むと、
// ヘッダーや AI 接続のダイアログ（zod などを含む）の JS が、ログインしていない人の公開ページにも毎回載るため。
// 初回は SSR し、chunk は HTML で先に読み込まれる。
const AiConnectProvider = dynamic(() =>
  import("@/features/ai-connect").then((module) => module.AiConnectProvider),
);
const AppHeader = dynamic(() =>
  import("./app-header").then((module) => module.AppHeader),
);

type AiConnectProviderProps = ComponentProps<
  typeof import("@/features/ai-connect").AiConnectProvider
>;
type AppHeaderProps = ComponentProps<typeof import("./app-header").AppHeader>;

export function LoggedInShell({
  principal,
  signIn,
  header,
  children,
}: Readonly<{
  principal: AiConnectProviderProps["principal"];
  signIn: AiConnectProviderProps["signIn"];
  header: AppHeaderProps;
  children: ReactNode;
}>) {
  return (
    // 「自分の AI をつなぐ」は、ログインした人のどの画面からも同じダイアログを開く。
    // ゲストは Google でログインしてからつなぎ、ログイン後は開いた画面へ戻る。
    <AiConnectProvider principal={principal} signIn={signIn}>
      <AppHeader {...header} />
      {/* ヘッダー以外の領域。画面全体のスクロールは禁止し、必要なら各ページ内で制御する */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        {children}
      </div>
    </AiConnectProvider>
  );
}
