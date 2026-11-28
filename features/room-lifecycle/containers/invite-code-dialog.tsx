"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import type {
  ParticipationConfirmation,
  ParticipationResult,
} from "@/contracts/room-participation";
import { notify } from "@/lib/notify";
import { rememberLastRoom } from "@/lib/room-client/last-room-storage";
import { joinRoom } from "../logic/actions";
import { entryDestination } from "../logic/entry-destination";
import { lifecycleNotify } from "../logic/lifecycle-notify";
import {
  participationSwitchKey,
  participationSwitchProps,
} from "../logic/participation-switch-props";
import { InviteCodeDialogView } from "../templates/invite-code-dialog-view";
import { ParticipationSwitch } from "./participation-switch";
// 招待URL (/invite/[code]) で開かれる確認画面のコンテナ。
// 招待コードを Dialog で表示し、確定で joinRoom Server Action を呼ぶ。
// 成功時は toast → スタート画面へ遷移（ホーム参加・作成と同じ経路）。
// hostName は page 側の lookup 成功後に必ず渡る。表示は
// templates/invite-code-dialog-view が担い、ここは配線に徹する。
import { RoomReauthentication } from "./room-reauthentication";

export type InviteCodeDialogProps = {
  currentUserId?: string;
  inviteCode: string;
  hostName: string;
  roomName: string | null;
};

export function InviteCodeDialog({
  currentUserId,
  inviteCode,
  hostName,
  roomName,
}: InviteCodeDialogProps) {
  const router = useRouter();
  const t = useTranslations("app.notifications") as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const operationId = useRef<string | undefined>(undefined);
  const [switching, setSwitching] = useState<
    | ParticipationConfirmation
    | Extract<ParticipationResult, { kind: "pending" | "rejected" }>
  >();
  const [reauth, setReauth] = useState(false);
  const [identityMessage, setIdentityMessage] = useState<string>();
  const [open, setOpen] = useState(true);
  const [pending, startTransition] = useTransition();

  // SSR で描画された直後に user が Dialog を見て「参加する」を押せるよう、
  // initial は open。Esc やオーバーレイクリックで閉じた場合は /home へ戻す。
  useEffect(() => {
    if (!open) {
      window.location.href = "/home";
    }
  }, [open]);

  function joinConfirmed() {
    setIdentityMessage(undefined);
    startTransition(async () => {
      const formData = new FormData();
      formData.append("code", inviteCode);
      operationId.current ??= crypto.randomUUID();
      formData.append("operationId", operationId.current);
      const result = await joinRoom(formData, currentUserId);
      if (!result.ok) {
        if (result.failedOperation) {
          setSwitching(result.failedOperation);
          return;
        }
        if (result.pendingOperation) {
          setSwitching(result.pendingOperation);
          return;
        }
        if (result.confirmation) {
          setSwitching(result.confirmation);
          return;
        }
        if (result.reason === "reauth_required") {
          setReauth(true);
          return;
        }
        if (result.reason === "identity_unavailable")
          setIdentityMessage(result.error);
        notify.error(result.error);
        return;
      }
      let href: string;
      try {
        href = await entryDestination(
          `/rooms/${result.roomId}/start`,
          result.roomId,
          result.entryToken,
        );
      } catch {
        notify.error(
          "ルームへの移動を確認できませんでした。もう一度お試しください。",
        );
        return;
      }
      if (currentUserId) rememberLastRoom(currentUserId, result.roomId);
      lifecycleNotify.rememberDeparture(
        result.roomId,
        result.operationId,
        result.exitedRoomNames,
      );
      if (!result.exitedRoomNames?.length) lifecycleNotify.joinedAsGuest(t);
      router.push(href);
    });
  }

  if (switching && currentUserId)
    return (
      <ParticipationSwitch
        key={participationSwitchKey(switching)}
        currentUserId={currentUserId}
        {...participationSwitchProps(switching)}
      />
    );
  if (reauth)
    return (
      <RoomReauthentication
        operation={{ kind: "join", inviteCode: inviteCode }}
        onBack={() => setReauth(false)}
      />
    );
  return (
    <InviteCodeDialogView
      message={identityMessage}
      inviteCode={inviteCode}
      hostName={hostName}
      roomName={roomName}
      open={open}
      pending={pending}
      onOpenChange={setOpen}
      onConfirm={joinConfirmed}
    />
  );
}
