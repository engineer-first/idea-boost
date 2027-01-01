"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AiSeat,
  ClientMessage,
  ProtocolMember,
  ServerMessage,
} from "@/contracts/room-protocol";

/** 外す相手。AI の席は持ち主も名前も持たないので、一覧での並び（何番目か）で示す。 */
export type MemberRemovalTarget =
  ProtocolMember | { userId: string; aiSeat: { index: number; count: number } };

export type MemberRemovalControls = {
  open: boolean;
  target: MemberRemovalTarget | null;
  pending: boolean;
  error: string | null;
  disconnected: boolean;
  blocked: boolean;
  /** 人は userId、AI の席は seatId を渡す。 */
  request: (targetId: string) => void;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

type Options = {
  currentUserId: string;
  connected: boolean;
  blocked: boolean;
  members: ProtocolMember[];
  aiSeats: readonly AiSeat[];
  send: (message: ClientMessage) => boolean;
};

function findTarget(
  members: readonly ProtocolMember[],
  aiSeats: readonly AiSeat[],
  targetId: string | undefined,
): MemberRemovalTarget | null {
  const member = members.find(({ userId }) => userId === targetId);
  if (member) return member;
  const index = aiSeats.findIndex(({ seatId }) => seatId === targetId);
  return index === -1
    ? null
    : {
        userId: aiSeats[index].seatId,
        aiSeat: { index, count: aiSeats.length },
      };
}

export function useMemberRemoval({
  currentUserId,
  connected,
  blocked,
  members,
  aiSeats,
  send,
}: Options): MemberRemovalControls & {
  applyMessage: (message: ServerMessage) => boolean;
  isPending: () => boolean;
} {
  const locale = useLocale();
  const t = useTranslations("app.boardMemberRemoval");
  const [selection, setSelection] = useState<{
    userId: string;
  } | null>(null);
  // 除外の確定後はサーバーが在籍一覧を先に更新し、ダイアログも閉じる途中で
  // 描画される。その間は選んだ時点の参加者を表示し、退出済みと誤表示しない。
  const [lastTarget, setLastTarget] = useState<MemberRemovalTarget | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operationRef = useRef<{ id: string; userId: string } | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finish = useCallback((message: string | null = null) => {
    operationRef.current = null;
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
    setPending(false);
    setError(message);
  }, []);
  useEffect(
    () => () => {
      if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    },
    [],
  );
  useEffect(() => {
    if (!connected && operationRef.current) finish(t("connectionLost"));
  }, [connected, finish, t]);
  const open = selection !== null;
  const liveTarget = findTarget(members, aiSeats, selection?.userId);
  const target = liveTarget ?? (pending || !open ? lastTarget : null);
  const request = useCallback(
    (userId: string) => {
      const requested = findTarget(members, aiSeats, userId);
      if (
        !connected ||
        blocked ||
        operationRef.current ||
        userId === currentUserId ||
        !requested
      )
        return;
      setError(null);
      setSelection({ userId });
      setLastTarget(requested);
    },
    [currentUserId, connected, blocked, members, aiSeats],
  );
  const onOpenChange = useCallback((value: boolean) => {
    if (!value && !operationRef.current) {
      setSelection(null);
      setError(null);
    }
  }, []);
  const onConfirm = useCallback(() => {
    if (!open || !liveTarget || !connected || blocked || operationRef.current)
      return;
    const operation = { id: crypto.randomUUID(), userId: liveTarget.userId };
    operationRef.current = operation;
    setPending(true);
    setError(null);
    if (
      !send({
        type: "member:remove",
        targetUserId: liveTarget.userId,
        operationId: operation.id,
      })
    ) {
      finish(t("sendFailed"));
      return;
    }
    if (operationRef.current === operation)
      timeoutRef.current = setTimeout(() => finish(t("resultUnknown")), 5000);
  }, [open, liveTarget, connected, blocked, send, finish, t]);
  const applyMessage = useCallback(
    (message: ServerMessage): boolean => {
      if (
        message.type === "member:removed" &&
        message.operationId === operationRef.current?.id &&
        message.targetUserId === operationRef.current.userId
      ) {
        finish();
        setSelection(null);
        return true;
      }
      if (
        message.type === "error" &&
        operationRef.current &&
        message.operationId === operationRef.current.id
      ) {
        finish(locale === "en" ? t("genericError") : message.message);
        return true;
      }
      if (
        (message.type === "member_left" &&
          message.userId === selection?.userId) ||
        (message.type === "ai-seat:left" &&
          message.seatId === selection?.userId)
      ) {
        finish();
        setSelection(null);
      }
      if (message.type === "outcome:published") {
        finish();
        setSelection(null);
      }
      if (
        message.type === "snapshot" &&
        selection &&
        !findTarget(
          message.members ?? [],
          message.aiSeats ?? [],
          selection.userId,
        )
      ) {
        finish();
        setSelection(null);
      }
      return false;
    },
    [selection, finish, locale, t],
  );
  const isPending = useCallback(() => operationRef.current !== null, []);
  return {
    open,
    target,
    pending,
    error,
    disconnected: !connected,
    blocked,
    request,
    onOpenChange,
    onConfirm,
    applyMessage,
    isPending,
  };
}
