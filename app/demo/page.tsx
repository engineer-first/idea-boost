// 展示のデモ（/demo）と 1 人で見るデモ（/demo?solo）の入口の Server Component。認証だけを持ち、見た目は demo-view に置く。
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getLoginPath } from "@/features/auth";
import { DEMO_PATH, SOLO_DEMO_PATH } from "@/lib/analytics/demo-session";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";
import { isAuthConfigured } from "@/lib/session/env";
import { DemoView, SoloDemoView } from "./demo-view";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return {
    title:
      (await getLocale()) === "en" ? "Demo | Idea Boost" : "デモ | Idea Boost",
    robots: { index: false },
  };
}

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ solo?: string }>;
}) {
  if (!isAuthConfigured()) redirect("/home");
  const user = await getCurrentUser();
  const solo = (await searchParams).solo !== undefined;
  // 1 人で見るデモは、ゲストを使える環境ならログインの画面を挟まない。
  const allowsGuest = getDeploymentSettings().allowedEmailDomains === null;
  if (!user && !(solo && allowsGuest))
    redirect(getLoginPath(solo ? SOLO_DEMO_PATH : DEMO_PATH));
  return (
    <main className="flex h-full min-h-0 flex-1 flex-col overflow-auto">
      {solo || !user ? (
        <SoloDemoView currentUserId={user?.sub} />
      ) : (
        <DemoView currentUserId={user.sub} />
      )}
    </main>
  );
}
