import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import {
  RoomInfoResponseSchema,
  RoomMembersResponseSchema,
} from "@/contracts/api";
import { isUuid } from "@/contracts/ids";
import { isLobby } from "@/contracts/phase";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { getLoginPath } from "@/features/auth";
import { buildInviteUrl } from "@/features/invite";
import {
  getRoomPageMetadata,
  RoomEntryPreview,
  RoomLobby,
  RoomSocketScript,
} from "@/features/room";
import {
  GuestIdentityUnavailable,
  ParticipationSwitch,
  RoomAdmissionGate,
  readParticipationRecovery,
} from "@/features/room-lifecycle";
import {
  isVerificationEnabled,
  VerificationFollower,
} from "@/features/verification";
import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";

import { getRequestBaseUrl } from "@/lib/session/request-base-url";
import {
  freshEntrySeconds,
  hasRoomEntryTime,
  issueRoomEntry,
} from "@/lib/session/room-entry";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return getRoomPageMetadata((await getLocale()) === "en" ? "en" : "ja");
}

type StartPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ verify?: string; entry?: string; tab?: string }>;
};

export default async function StartPage({
  params,
  searchParams,
}: StartPageProps) {
  const { id } = await params;
  const query = await searchParams;
  const follow = isVerificationEnabled() && query?.verify === "follow";
  const targetQuery = new URLSearchParams();
  if (follow) targetQuery.set("verify", "follow");
  if (query?.entry) targetQuery.set("entry", query.entry);
  const suffix = targetQuery.size ? `?${targetQuery}` : "";

  if (!isUuid(id)) {
    notFound();
  }

  const user = await getCurrentUser();
  if (!user) {
    return (
      <GuestIdentityUnavailable
        loginHref={getLoginPath(`/rooms/${id}/start${suffix}`, "/home")}
      />
    );
  }

  // メンバー一覧（初期表示用）は読むだけの問い合わせなので、ルームの問い合わせと並べて始める。
  // 非 2xx・不正ボディ・ネットワーク障害でも snapshot で復元できるので空配列へ倒す。
  const membersRequest = readInitialMembers(id);

  // セッション必須・メンバー必須（api-worker 側で判定、404 なら notFound）。
  const res = await apiFetch(`/api/rooms/${id}`);
  const recovery = await readParticipationRecovery(res);
  if (recovery?.kind === "pending")
    return (
      <ParticipationSwitch
        currentUserId={user.sub}
        pendingOperation={recovery}
      />
    );
  if (recovery?.kind === "rejected" && recovery.failure)
    return (
      <ParticipationSwitch
        currentUserId={user.sub}
        failedOperation={recovery}
      />
    );
  if (recovery?.kind === "confirmation")
    return (
      <ParticipationSwitch
        currentUserId={user.sub}
        confirmation={recovery.confirmation}
      />
    );
  if (!res.ok) {
    notFound();
  }
  const parsed = RoomInfoResponseSchema.safeParse(await res.json());
  if (!parsed.success) {
    notFound();
  }

  // 既に課題整理を開始していればボードへ直行する。
  if (!isLobby(parsed.data.phase)) {
    redirect(`/rooms/${parsed.data.roomId}${suffix}`);
  }

  const initialMembers = await membersRequest;

  const inviteUrl = buildInviteUrl(
    await getRequestBaseUrl(),
    parsed.data.inviteCode,
  );

  // 作成/参加はホーム / 招待 URL 側クライアントが成功時に router.push でこのスタート画面へ遷移させる。
  const enough = hasRoomEntryTime(user);
  const freshEntryForMs = freshEntrySeconds(user) * 1000;
  const admission = enough
    ? await issueRoomEntry(id, user, "board")
    : undefined;
  const content = (
    <main className="flex h-full min-h-0 flex-1 flex-col gap-6 overflow-hidden py-4">
      {follow && <VerificationFollower roomId={id} />}
      {/* 読み直しで、JS の読み込みを待たずに接続を張る。入室の確認が要るときは張らない。 */}
      {enough && !query?.entry && <RoomSocketScript roomId={id} />}
      <div className="min-h-0 flex-1 overflow-hidden">
        <RoomLobby
          key={parsed.data.roomId}
          roomId={parsed.data.roomId}
          entryAdmission={admission}
          freshEntryForMs={freshEntryForMs}
          freshEntryUntil={Date.now() + freshEntryForMs}
          boardHref={follow ? `/rooms/${id}${suffix}` : undefined}
          inviteCode={parsed.data.inviteCode}
          inviteUrl={inviteUrl}
          currentUserId={user.sub}
          initialPhase={parsed.data.phase}
          initialMembers={initialMembers}
        />
      </div>
    </main>
  );
  return (
    <RoomAdmissionGate
      key={`${user.sub}:${user.exp}:${id}:${query?.entry ?? "fresh"}`}
      roomId={id}
      departure={{
        operationId: parsed.data.operationId,
        exitedRoomNames: parsed.data.exitedRoomNames,
      }}
      sessionKind={user.kind}
      fallback={
        <RoomEntryPreview
          roomId={id}
          phase={parsed.data.phase}
          members={initialMembers}
          currentUserId={user.sub}
          inviteCode={parsed.data.inviteCode}
          inviteUrl={inviteUrl}
        />
      }
      stage="lobby"
      entryToken={query?.entry}
      allowFreshEntry={enough}
      freshAdmission={admission}
    >
      {content}
    </RoomAdmissionGate>
  );
}

async function readInitialMembers(id: string): Promise<ProtocolMember[]> {
  try {
    const membersRes = await apiFetch(`/api/rooms/${id}/members`);
    const membersParsed = membersRes.ok
      ? RoomMembersResponseSchema.safeParse(
          await membersRes.json().catch(() => null),
        )
      : null;
    return membersParsed?.success ? membersParsed.data.members : [];
  } catch {
    return [];
  }
}
