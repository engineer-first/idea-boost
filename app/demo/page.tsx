// 展示のデモの入口（/demo）の Server Component。認証だけを持ち、見た目は demo-view に置く。
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getLoginPath } from "@/features/auth";
import { getCurrentUser } from "@/lib/session/current-user";
import { isAuthConfigured } from "@/lib/session/env";
import { DemoView } from "./demo-view";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return {
    title:
      (await getLocale()) === "en" ? "Demo | Idea Boost" : "デモ | Idea Boost",
    robots: { index: false },
  };
}

export default async function DemoPage() {
  if (!isAuthConfigured()) redirect("/home");
  const user = await getCurrentUser();
  if (!user) redirect(getLoginPath("/demo"));
  return (
    <main className="flex h-full min-h-0 flex-1 flex-col overflow-auto">
      <DemoView currentUserId={user.sub} />
    </main>
  );
}
