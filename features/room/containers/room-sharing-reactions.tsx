"use client";

import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  type Ref,
  useContext,
  useImperativeHandle,
  useMemo,
} from "react";
import type { RoomPhase } from "@/contracts/phase";
import type {
  ClientMessage,
  ProtocolMember,
  ServerMessage,
} from "@/contracts/room-protocol";
import type { RoomScreenConnectionStatus } from "../logic/connection-status";
import {
  type UseSharingReactionsResult,
  useSharingReactions,
} from "../logic/use-sharing-reactions";
import { SharingReactionChoices } from "../molecules/sharing-reaction-choices";
import { SharingReactionControls } from "../molecules/sharing-reaction-controls";
import { SharingReactionDisplay } from "../molecules/sharing-reaction-display";

export type SharingReactionMessageHandler = {
  applyMessage: (message: ServerMessage, receivedAt?: number) => void;
};

export type RoomSharingReactionsProps = {
  phase: RoomPhase;
  phaseRevision: number;
  connectionStatus: RoomScreenConnectionStatus;
  blocked?: boolean;
  send: (message: ClientMessage) => boolean | undefined;
  messageRef: Ref<SharingReactionMessageHandler>;
  children: ReactNode;
};

const SharingReactionsContext = createContext<UseSharingReactionsResult | null>(
  null,
);

export function RoomSharingReactions({
  phase,
  phaseRevision,
  connectionStatus,
  blocked,
  send,
  messageRef,
  children,
}: RoomSharingReactionsProps) {
  const reactions = useSharingReactions({
    phase,
    phaseRevision,
    connectionStatus,
    blocked,
    send,
  });
  useImperativeHandle(
    messageRef,
    () => ({ applyMessage: reactions.applyMessage }),
    [reactions.applyMessage],
  );
  return (
    <SharingReactionsContext value={reactions}>
      {children}
    </SharingReactionsContext>
  );
}

function useRoomSharingReactions(): UseSharingReactionsResult {
  const reactions = useContext(SharingReactionsContext);
  if (reactions === null)
    throw new Error("RoomSharingReactions の内側で使用してください。");
  return reactions;
}

export type RoomSharingReactionControlsProps = { disabled?: boolean };

export function RoomSharingReactionControls({
  disabled = false,
}: RoomSharingReactionControlsProps) {
  const { canSendReaction, sendReaction } = useRoomSharingReactions();
  return (
    <SharingReactionControls
      disabled={disabled || !canSendReaction}
      onSendReaction={sendReaction}
    />
  );
}

/** 発表者の案内の中に並べる、聞く人のリアクション。 */
export function RoomSharingReactionChoices({
  disabled = false,
}: RoomSharingReactionControlsProps) {
  const { canSendReaction, sendReaction } = useRoomSharingReactions();
  return (
    <SharingReactionChoices
      disabled={disabled || !canSendReaction}
      onSendReaction={sendReaction}
      large
    />
  );
}

export type RoomSharingReactionDisplayProps = {
  members: readonly ProtocolMember[];
  currentUserId: string;
};

export function RoomSharingReactionDisplay({
  members,
  currentUserId,
}: RoomSharingReactionDisplayProps) {
  const t = useTranslations("app.boardReaction");
  const { reactions } = useRoomSharingReactions();
  // 名前は配信に載せず、手元の参加者の一覧から引く。退出した人は出さない。
  const shown = useMemo(
    () =>
      reactions.map((reaction) => ({
        ...reaction,
        senders: reaction.senderIds.flatMap((senderId) => {
          const member = members.find(({ userId }) => userId === senderId);
          if (!member) return [];
          return [
            senderId === currentUserId ? { ...member, name: t("you") } : member,
          ];
        }),
      })),
    [reactions, members, currentUserId, t],
  );
  return <SharingReactionDisplay reactions={shown} />;
}
