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
  readParticipationRecovery,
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
  const roomRequest = apiFetch(`/api/rooms/${id}`);
  // 完了していて結果を使わないときに、失敗を受け手の無いまま残さない。
  roomRequest.catch(() => {});

  // 完了時の閲覧権は退出後も残るため、現在の在籍より先に確認する。
  let completed: Response;
  try {
    completed = await apiFetch(`/api/completed-rooms/${id}`, {
      cache: "no-store",
    });
  } catch {
    redirect(`/completed-rooms/${id}`);
  }
  if (completed.ok) redirect(`/completed-rooms/${id}`);
  if (completed.status !== 404) {
    // 一時障害も再訪ページの再取得へ。作業用の本文や招待情報へfallbackしない。
    redirect(`/completed-rooms/${id}`);
  }

  // メンバーシップは api-worker（の先の RoomDO）が判定する。
  // 非メンバー・存在しないルームはどちらも 404 で返るため、そのまま notFound() へ。
  const res = await roomRequest;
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

  // lobby 状態なら付箋画面に直行させず、スタート画面へ誘導する。
  // 課題整理の全ステップはボードを直接開く。
  if (isLobby(parsed.data.phase)) {
    redirect(`/rooms/${parsed.data.roomId}/start${suffix}`);
  }

  // メンバー一覧を SSR で取得して初回描画時の flicker を抑える。
  const initialMembers = await membersRequest;

  // 本番は設定値、Previewはgatewayが確認したPRのoriginから招待URLを作る。
  const inviteUrl = buildInviteUrl(
    await getRequestBaseUrl(),
    parsed.data.inviteCode,
  );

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
            settings.aiFeatures
              ? `/api/rooms/${parsed.data.roomId}/voice`
              : null
          }
        >
          <RoomBoard
            key={parsed.data.roomId}
            roomId={parsed.data.roomId}
            inviteCode={parsed.data.inviteCode}
            inviteUrl={inviteUrl}
            currentUserId={user.sub}
            initialMembers={initialMembers}
            initialPhase={parsed.data.phase}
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
        operationId: parsed.data.operationId,
        exitedRoomNames: parsed.data.exitedRoomNames,
      }}
      sessionKind={user.kind}
      fallback={
        <RoomEntryPreview
          phase={parsed.data.phase}
          members={initialMembers}
          currentUserId={user.sub}
          inviteCode={parsed.data.inviteCode}
          inviteUrl={inviteUrl}
        />
      }
      // 成果の続きの盤面へは、開き始めから盤面が出るまで同じ待ちの画面を続ける。
      pending={
        parsed.data.phase.kind === "free" ? <OpeningBoardView /> : undefined
      }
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
