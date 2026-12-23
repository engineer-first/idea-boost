import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  isValidInviteCode,
  normalizeInviteCode,
} from "@/contracts/invite-code";
import { getLoginPath } from "@/features/auth";
import {
  InviteCodeDialog,
  InviteStatusView,
  inviteMetadata,
} from "@/features/room-lifecycle";
import {
  hasDemoLinkMark,
  withDemoLinkMark,
} from "@/lib/analytics/demo-session";
import { lookupRoomByInviteCode } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = inviteMetadata;

type InvitePageProps = {
  params: Promise<{ inviteCode: string }>;
  searchParams?: Promise<{ from?: string | string[] }>;
};

export default async function InvitePage({
  params,
  searchParams,
}: InvitePageProps) {
  const { inviteCode: raw } = await params;
  const code = normalizeInviteCode(raw);
  if (!isValidInviteCode(code)) {
    return <InviteStatusView kind="invalid" />;
  }

  const user = await getCurrentUser();
  if (!user) {
    // 照会APIはセッション必須（未認証は401）のため、not_found / ended は選択画面から戻った後に表示する。
    // 展示のデモの QR から来た印は、計測で見分けられるようログインの後まで残す。
    const path = `/invite/${code}`;
    const fromDemo = hasDemoLinkMark((await searchParams)?.from);
    redirect(getLoginPath(fromDemo ? withDemoLinkMark(path) : path));
  }

  const lookup = await lookupRoomByInviteCode(code);
  // 参加していた人は、終わりの知らせを挟まずに成果へ送る。
  if (lookup.kind === "ended" && lookup.completedRoomId)
    redirect(`/completed-rooms/${lookup.completedRoomId}`);
  if (
    lookup.kind === "not_found" ||
    lookup.kind === "ended" ||
    lookup.kind === "expired" ||
    lookup.kind === "locked"
  ) {
    return <InviteStatusView kind={lookup.kind} />;
  }
  if (lookup.kind === "unavailable") {
    return (
      <InviteStatusView kind="unavailable" retryHref={`/invite/${code}`} />
    );
  }

  return (
    <InviteCodeDialog
      currentUserId={user.sub}
      inviteCode={lookup.room.inviteCode}
      hostName={lookup.room.hostName}
      roomName={lookup.room.roomName ?? null}
    />
  );
}
