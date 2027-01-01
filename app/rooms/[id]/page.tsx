import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { RoomMembersResponseSchema } from "@/contracts/api";
import { isUuid } from "@/contracts/ids";
import { isLobby } from "@/contracts/phase";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { getLoginPath, signOut } from "@/features/auth";
import { OutcomeHistoryOverlay } from "@/features/completed-rooms";
import { buildInviteUrl } from "@/features/invite";
import { VoiceInputSettingProvider } from "@/features/notes";
import {
  getRoomPageMetadata,
  RoomBoard,
  RoomEntryPreview,
  RoomSocketScript,
} from "@/features/room";
import {
  GuestIdentityUnavailable,
  OpeningBoardView,
  ParticipationSwitch,
  RoomAdmissionGate,
  RoomUnconfirmedView,
  readRoomCompletion,
  readRoomPageAccess,
} from "@/features/room-lifecycle";
import {
  isVerificationEnabled,
  VerificationFollower,
} from "@/features/verification";
import { apiFetch } from "@/lib/api-client";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";

import { getRequestBaseUrl } from "@/lib/session/request-base-url";
import { hasRoomEntryTime } from "@/lib/session/room-entry";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return getRoomPageMetadata((await getLocale()) === "en" ? "en" : "ja");
}

type RoomPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ verify?: string; entry?: string; tab?: string }>;
};

export default async function RoomPage({
  params,
  searchParams,
}: RoomPageProps) {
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
        loginHref={getLoginPath(`/rooms/${id}${suffix}`, "/home")}
      />
    );
  }

  // メンバー一覧は読むだけの問い合わせなので、完了の確認・ルームの問い合わせと並べて始める。
  // 使うのは盤面を出すときだけ。非 2xx・不正ボディ・ネットワーク障害でも snapshot で
  // 復元できるので、空配列へ倒す。
  const membersRequest = readInitialMembers(id);
  // ルームの問い合わせも並べて始める。完了したルームでは、途中の移動に触れずに読むだけで返る
  // （workers/completed-rooms.spec.ts）。結果を使うのは、下の完了の確認が終わってから。
  // 進行中のルームは、完了の確認が失敗しても、開いた本人の途中の移動が進むことがある（開き直しと同じ）。
  const accessRequest = readRoomPageAccess(apiFetch(`/api/rooms/${id}`));

  // 完了時の閲覧権は退出後も残るため、現在の在籍より先に確認する。
  const completion = await readRoomCompletion(
    apiFetch(`/api/completed-rooms/${id}`, { cache: "no-store" }),
  );
  // 本人と認められない（401・403）ときの案内は、成果の画面が持つ。
  if (completion === "completed" || completion === "denied")
    redirect(`/completed-rooms/${id}`);
  // 確かめられないだけで成果へ送ると、回復した後は「閲覧できる本人ではない」と出てルームへ戻れない。
  // 完了したかが分からない間は、ルームの結果が届いていても作業用の本文や招待情報を出さない。
  if (completion === "unconfirmed")
    return <RoomUnconfirmedView retryHref={`/rooms/${id}${suffix}`} />;

  // メンバーシップは api-worker（の先の RoomDO）が判定する。
  // 非メンバー・存在しないルームはどちらも 404 で返るため、そのまま notFound() へ。
  const access = await accessRequest;
  if (access.kind === "switching")
    return (
      <ParticipationSwitch currentUserId={user.sub} {...access.switchProps} />
    );
  if (access.kind === "missing") notFound();
  if (access.kind === "unconfirmed")
    return <RoomUnconfirmedView retryHref={`/rooms/${id}${suffix}`} />;
  const { room } = access;

  // lobby 状態なら付箋画面に直行させず、スタート画面へ誘導する。
  // 課題整理の全ステップはボードを直接開く。
  if (isLobby(room.phase)) {
    redirect(`/rooms/${room.roomId}/start${suffix}`);
  }

  // メンバー一覧を SSR で取得して初回描画時の flicker を抑える。
  const initialMembers = await membersRequest;

  // 本番は設定値、Previewはgatewayが確認したPRのoriginから招待URLを作る。
  const inviteUrl = buildInviteUrl(await getRequestBaseUrl(), room.inviteCode);

  // key={roomId} で、クライアント遷移（/rooms/A → /rooms/B）時に RoomBoard を
  // 強制的に再マウントする。これがないと notes state（や draggingNoteId）が
  // 旧ルームの値を保持し、新ルームの snapshot が届くまで旧データが表示される。
  const enough = hasRoomEntryTime(user);
  const settings = getDeploymentSettings();
  const content = (
    <main className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {follow && <VerificationFollower roomId={id} />}
      {/* 読み直しで、JS の読み込みを待たずに接続を張る。入室の確認が要るときは張らない。 */}
      {enough && !query?.entry && <RoomSocketScript roomId={id} />}
      <div className="min-h-0 flex-1 overflow-hidden">
        <VoiceInputSettingProvider
          enabled={settings.voiceInput}
          // AI を使わない環境では声も送らず、端末内の認識だけを使う。
          endpoint={
            settings.aiFeatures ? `/api/rooms/${room.roomId}/voice` : null
          }
        >
          <RoomBoard
            key={room.roomId}
            roomId={room.roomId}
            inviteCode={room.inviteCode}
            inviteUrl={inviteUrl}
            currentUserId={user.sub}
            initialMembers={initialMembers}
            initialPhase={room.phase}
            sessionKind={user.kind}
            signOutAction={signOut}
            aiFeatures={settings.aiFeatures}
            outcomeHistory={<OutcomeHistoryOverlay />}
            outcomeOpening={<OpeningBoardView />}
          />
        </VoiceInputSettingProvider>
      </div>
    </main>
  );

  return (
    <RoomAdmissionGate
      key={`${user.sub}:${user.exp}:${id}:${query?.entry ?? "fresh"}`}
      roomId={id}
      departure={{
        operationId: room.operationId,
        exitedRoomNames: room.exitedRoomNames,
      }}
      sessionKind={user.kind}
      fallback={
        <RoomEntryPreview
          phase={room.phase}
          members={initialMembers}
          currentUserId={user.sub}
          inviteCode={room.inviteCode}
          inviteUrl={inviteUrl}
        />
      }
      // 成果の続きの盤面へは、開き始めから盤面が出るまで同じ待ちの画面を続ける。
      pending={room.phase.kind === "free" ? <OpeningBoardView /> : undefined}
      entryToken={query?.entry}
      allowFreshEntry={enough}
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
