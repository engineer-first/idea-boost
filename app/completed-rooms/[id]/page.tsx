import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { isUuid } from "@/contracts/ids";
import { getLoginPath } from "@/features/auth";
import {
  CompletedOutcome,
  CompletedRoomsUnavailableView,
  getCompletedRoomsTitle,
} from "@/features/completed-rooms";
import { CHECK_IN_RETURN_PARAM } from "@/features/room";
import {
  MoveToOutcomeBoard,
  OpenOutcomeBoard,
} from "@/features/room-lifecycle";
import { getCurrentUser } from "@/lib/session/current-user";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: getCompletedRoomsTitle(await getLocale()) };
}
/**
 * 成果を開いたら、最初から続きのキャンバス（1 つの盤面）に入る。
 * 今までのページの形の印（?view=page・?step=…・?account_link=…）が付いた古いアドレスも、同じく盤面へ入る。
 * カレンダーの予定から戻った印（?checkin=1）だけは、盤面で次の一歩の欄を開くために渡す。
 */
export default async function CompletedRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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
  return (
    <OpenOutcomeBoard
      key={`${user.sub}:${id}`}
      originRoomId={id}
      currentUserId={user.sub}
      checkInReturn={query[CHECK_IN_RETURN_PARAM] === "1"}
      fallback={
        <CompletedOutcome
          key={`${user.sub}:${id}`}
          roomId={id}
          openBoard={
            <MoveToOutcomeBoard originRoomId={id} currentUserId={user.sub} />
          }
        />
      }
    />
  );
}
