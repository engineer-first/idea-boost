import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { isUuid } from "@/contracts/ids";
import { getLoginPath, startGoogleAccountLink } from "@/features/auth";
import {
  CompletedRoomsUnavailableView,
  getCompletedRoomsTitle,
} from "@/features/completed-rooms";
import { OutcomeGraph } from "@/features/room";
import { getCurrentUser } from "@/lib/session/current-user";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: getCompletedRoomsTitle(await getLocale()) };
}
/** 成果から PRD を組み立てるキャンバス。閲覧できるかは api-worker が毎回確かめる。 */
export default async function CompletedRoomGraphPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const path = `/completed-rooms/${id}/graph`;
  const user = await getCurrentUser();
  if (!user)
    return (
      <CompletedRoomsUnavailableView loginHref={getLoginPath(path, "/home")} />
    );
  return (
    <OutcomeGraph
      key={`${user.sub}:${id}`}
      roomId={id}
      userId={user.sub}
      signedIn={user.kind === "account"}
      onSignIn={
        user.kind === "guest"
          ? startGoogleAccountLink.bind(null, path)
          : undefined
      }
    />
  );
}
