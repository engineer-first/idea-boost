// 「自分でカスタム」（/home/flow）の Server Component。認証と searchParams の読み取りだけを持つ。
// ホームの「自分でカスタマイズ」から同じタブで移り、ここで作って終わる（2026-12-08 のオーナーの決定）。
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ROOM_CREATION_NAME_MAX } from "@/contracts/room-creation";
import { RoomStartChoiceSchema } from "@/contracts/room-recipes";
import { getLoginPath } from "@/features/auth";
import { getCurrentUser } from "@/lib/session/current-user";
import { isAuthConfigured } from "@/lib/session/env";
import { HomeFlowView } from "./home-flow-view";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return {
    title:
      (await getLocale()) === "en"
        ? "Build your flow | Idea Boost"
        : "流れを組み立てる | Idea Boost",
  };
}

type HomeFlowPageProps = {
  searchParams: Promise<{ base?: string | string[]; name?: string | string[] }>;
};

export default async function HomeFlowPage({
  searchParams,
}: HomeFlowPageProps) {
  if (!isAuthConfigured()) redirect("/home");
  const user = await getCurrentUser();
  if (!user) redirect(getLoginPath("/home/flow"));
  const params = await searchParams;
  const name = typeof params.name === "string" ? params.name : "";
  return (
    <main className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <HomeFlowView
        currentUserId={user.sub}
        base={RoomStartChoiceSchema.catch("thorough").parse(params.base)}
        initialName={name.slice(0, ROOM_CREATION_NAME_MAX + 10)}
      />
    </main>
  );
}
