import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ACCOUNT_LINK_RESULT_PARAM } from "@/contracts/account-link";
import { isUuid } from "@/contracts/ids";
import {
  AccountLinkSection,
  getLoginPath,
  parseAccountLinkResult,
  startGoogleAccountLink,
} from "@/features/auth";
import {
  CompletedRoomDetail,
  CompletedRoomsUnavailableView,
  getCompletedRoomsTitle,
} from "@/features/completed-rooms";
import { OUTCOME_STEP_PARAM } from "@/features/room";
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
  searchParams: Promise<{ account_link?: string | string[] }>;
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
    <CompletedRoomDetail
      key={`${user.sub}:${id}`}
      roomId={id}
      userId={user.sub}
      aiFeatures={getDeploymentSettings().aiFeatures}
      prdSignIn={
        user.kind === "guest"
          ? startGoogleAccountLink.bind(
              null,
              `/completed-rooms/${id}?${OUTCOME_STEP_PARAM}=prd`,
            )
          : undefined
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
}
