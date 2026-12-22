"use client";

// ログイン後画面共通のヘッダー。
// login など未ログイン画面では root layout が描画しない。
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import { AiConnectButton } from "@/features/ai-connect";
import { deleteAccount, signOut } from "@/features/auth";
import { LOGGED_IN_LANDING_PATHS } from "@/lib/landing-path";
import { cn } from "@/lib/utils";

// root layoutがAppHeaderを描画しない匿名LPでは、ユーザーメニューのchunkを取得しない。
// 初回はSSRし、client遷移の取得待ちではメニューの操作領域を確保する。
const UserMenu = dynamic(
  () => import("./user-menu").then((module) => module.UserMenu),
  {
    loading: () => (
      <span
        aria-hidden="true"
        data-testid="user-menu-placeholder"
        className="block min-h-11 min-w-11"
      />
    ),
  },
);

export type AppHeaderProps = {
  // 表示名（メールは出さない）。空ならユーザー名は描画しない。
  userName: string;
  sessionKind?: "guest" | "account";
  currentUserId?: string;
};

export function AppHeader({
  userName,
  currentUserId,
  sessionKind,
}: AppHeaderProps) {
  const pathname = usePathname();
  const locale = useLocale();
  // スプリント開始後のボードだけは、進行レールへ統合してキャンバスを広く保つ。
  // /start のロビーなど、前後の画面では共通ヘッダーを維持する。
  if (/^\/rooms\/[^/]+$/.test(pathname)) return null;
  // LP と運営者のページは独自の配色を持つため、ログイン中も自身のヘッダーを使う。
  if (["/", "/en", "/about", "/en/about"].includes(pathname)) return null;
  // 解説ページも LP と同じく自身のヘッダーにロゴを持つため、ロゴを2段に並べない。
  if (/^(\/en)?\/guides(\/|$)/.test(pathname)) return null;

  return (
    <header
      className={cn(
        "sticky top-0 z-50 flex shrink-0 print:hidden items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80",
        // ホームの PC の幅は画面いっぱいがホワイトボードなので、ヘッダーだけ白く浮かせず、点々の地を
        // 上まで続ける（2026-12-23 オーナーの決定。境目は use-wide-home と同じ）。
        pathname === "/home" &&
          "min-[1200px]:border-transparent min-[1200px]:bg-transparent min-[1200px]:backdrop-blur-none min-[1200px]:supports-[backdrop-filter]:bg-transparent",
      )}
      data-testid="app-header"
    >
      {/* LP のヘッダーと同じアイコン＋主色の字でブランドをそろえる。
          ルームに入る途中（開始待ち・招待・チーム端末）では、押して誤って離れないようリンクにしない。 */}
      {!/^\/(rooms|invite|team-device)(\/|$)/.test(pathname) ? (
        <Link
          href={LOGGED_IN_LANDING_PATHS[locale === "en" ? "en" : "ja"]}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md text-base font-bold tracking-tight text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          data-testid="app-header-brand"
        >
          <Image
            src="/brand/ideaboost-icon-96.png"
            width={28}
            height={28}
            alt=""
            unoptimized
          />
          Idea Boost
        </Link>
      ) : (
        <p
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-base font-bold tracking-tight text-primary"
          data-testid="app-header-brand"
        >
          <Image
            src="/brand/ideaboost-icon-96.png"
            width={28}
            height={28}
            alt=""
            unoptimized
          />
          Idea Boost
        </p>
      )}
      <div className="flex min-w-0 items-center gap-3">
        {/* 自分の AI をつなぐ入口。盤面・成果画面の入口と同じアイコンと言葉にする。 */}
        <AiConnectButton
          from={
            pathname === "/home"
              ? "home"
              : /^\/completed-rooms\/[^/]+$/.test(pathname)
                ? "outcome"
                : "page"
          }
        />
        {/* 画面を移ったらメニューと確認の開閉状態を初期化する。 */}
        <UserMenu
          key={pathname}
          signOutAction={signOut}
          deleteAccountAction={deleteAccount}
          userName={userName}
          currentUserId={currentUserId}
          sessionKind={sessionKind}
          isHome={pathname === "/home"}
        />
      </div>
    </header>
  );
}
