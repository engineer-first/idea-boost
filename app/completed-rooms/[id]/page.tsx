import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ACCOUNT_LINK_RESULT_PARAM } from "@/contracts/account-link";
import { isUuid } from "@/contracts/ids";
import {
  AccountLinkSection,
  getLoginPath,
  parseAccountLinkResult,
} from "@/features/auth";
import {
  CompletedRoomDetail,
  CompletedRoomsUnavailableView,
  getCompletedRoomsTitle,
} from "@/features/completed-rooms";
import { ContinueOnCanvas, OpenOutcomeBoard } from "@/features/room-lifecycle";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: getCompletedRoomsTitle(await getLocale()) };
}
export default async function CompletedRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    account_link?: string | string[];
    view?: string | string[];
    checkin?: string | string[];
    step?: string | string[];
  }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await getCurrentUser();
  if (!user)
    return (
      <CompletedRoomsUnavailableView
        loginHref={getLoginPath(`/completed-rooms/${id}`, "/home")}
      />
    );
  const query = await searchParams;
  const page = (
    <CompletedRoomDetail
      key={`${user.sub}:${id}`}
      roomId={id}
      aiFeatures={getDeploymentSettings().aiFeatures}
      continueEntry={
        <ContinueOnCanvas originRoomId={id} currentUserId={user.sub} />
      }
      accountLink={
        <AccountLinkSection
          layout="inline"
          status={user.kind === "guest" ? "guest" : "linked"}
          next={`/completed-rooms/${id}`}
          result={parseAccountLinkResult(query[ACCOUNT_LINK_RESULT_PARAM])}
        />
      }
    />
  );
  // 今までのページの形は ?view=page で残す（戻し方）。振り返りの戻り・段の指定・連携の結果は、ページの中で扱う。
  const pageOnly =
    query.view === "page" ||
    query.checkin !== undefined ||
    query.step !== undefined ||
    query.account_link !== undefined;
  if (pageOnly) return page;
  // 成果を開いたら、最初から続きのキャンバス（1 つの盤面）に入る。入らないときはページの形を見せる。
  return (
    <OpenOutcomeBoard
      key={`${user.sub}:${id}`}
      originRoomId={id}
      currentUserId={user.sub}
      page={page}
    />
  );
}
