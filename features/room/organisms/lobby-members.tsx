"use client";

import { Pencil, Plus, Repeat } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Spinner } from "@/components/ui/spinner";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AiSeat } from "@/contracts/room-protocol";
import {
  MemberAvatar,
  MemberSelection,
  NOTE_COLOR_NAMES,
} from "@/features/room-members";
import { aiSeatLabel } from "../logic/ai-seat-label";
import type { Member } from "../logic/room-reducer";
import type { RoomAvatarControls } from "../logic/use-room-avatar";
import styles from "./lobby-members.module.css";

export type LobbyMembersProps = {
  members: Member[];
  currentUserId: string;
  connectedUserIds?: readonly string[];
  disabled: boolean;
  nameDisabled?: boolean;
  onEditSelf?: () => void;
  // 外す相手を選ぶ。人は userId、AI の席は seatId を渡す。
  onSelectMember?: (targetId: string) => void;
  avatarChange?: RoomAvatarControls;
  avatarDescriptionId?: string;
  // ルームに入った AI の席（ADR 0055）。人の後ろに AI として並べる。
  aiSeats?: readonly AiSeat[];
  // 渡すと、最後に「自分の AI を入れる」空き席を置き、1 人でも 1 人＋AI でも始められると形で見せる。
  onInviteAi?: () => void;
};

// AI の席と空き席を並べるのは、人と合わせて 4 席（人の顔を大きく出す並び）に収まる間だけ。
// 1 人でも 1 人＋AI でも始められると見せるための席なので、人が多いルームでは並びを変えない。
export const LOBBY_SEATS_WITH_AI_MAX = 4;

export function lobbyExtraSeats(
  memberCount: number,
  aiSeatCount: number,
  canInvite: boolean,
): { aiSeats: number; invite: boolean } {
  const room = Math.max(0, LOBBY_SEATS_WITH_AI_MAX - memberCount);
  const aiSeats = Math.min(aiSeatCount, room);
  return { aiSeats, invite: canInvite && aiSeats < room };
}

// PC では待機領域の幅からも上限を決め、列に収まらない大きさにしない。
const AVATAR_SIZE =
  "min(var(--lobby-avatar-size), var(--lobby-avatar-fit, var(--lobby-avatar-size)))";

export function LobbyMembers({
  members,
  currentUserId,
  connectedUserIds,
  disabled,
  nameDisabled = false,
  onEditSelf,
  onSelectMember,
  avatarChange,
  avatarDescriptionId,
  aiSeats = [],
  onInviteAi,
}: LobbyMembersProps) {
  const locale = useLocale();
  const t = useTranslations("app.lobbyMembers");
  const memberMessages = useTranslations("app.boardMemberRemoval") as (
    key: string,
  ) => string;
  // 並べる席の数。AI の席と空き席も、人と同じ大きさの 1 席として数える。
  const extra = lobbyExtraSeats(
    members.length,
    aiSeats.length,
    onInviteAi !== undefined,
  );
  const seatCount = members.length + extra.aiSeats + (extra.invite ? 1 : 0);
  const density =
    seatCount <= 4 ? "spacious" : seatCount <= 10 ? "medium" : "compact";
  const size = density === "spacious" ? 192 : density === "medium" ? 112 : 96;
  return (
    <TooltipProvider>
      <fieldset
        aria-label={t("participants")}
        data-testid="room-members"
        data-density={density}
        data-count={seatCount}
        className={styles.members}
      >
        {members.map((member) => {
          const isMe = member.userId === currentUserId;
          const isConnected = connectedUserIds?.includes(member.userId);
          const avatar = (
            <MemberAvatar
              key={member.avatarId}
              name={member.name}
              color={member.color}
              avatarId={member.avatarId}
              isConnected={isConnected}
              isMe={isMe}
              size={size}
              style={{
                width: AVATAR_SIZE,
                height: AVATAR_SIZE,
              }}
            />
          );
          const name = (
            <span className={styles.nameText} title={member.name}>
              {member.name}
            </span>
          );
          const hasDuplicateName = members.some(
            (other) =>
              other.userId !== member.userId && other.name === member.name,
          );
          const duplicateColorName =
            locale === "en"
              ? memberMessages(`colors.${member.color}`)
              : NOTE_COLOR_NAMES[member.color];
          const status = (
            <span className={styles.status}>
              {isMe ? t("you") : null}
              {isConnected === false ? (
                <span>{isMe ? t("youDisconnected") : t("disconnected")}</span>
              ) : null}
              {hasDuplicateName ? <span> {duplicateColorName}</span> : null}
            </span>
          );
          return (
            <div
              key={member.userId}
              className={styles.member}
              data-testid={`member-row-${member.userId}`}
              data-self={isMe ? "true" : undefined}
            >
              {isMe ? (
                <>
                  {avatarChange ? (
                    <button
                      type="button"
                      className={styles.avatarButton}
                      aria-label={
                        avatarChange.pending
                          ? t("avatarChanging")
                          : t("changeMyAvatar")
                      }
                      aria-describedby={avatarDescriptionId}
                      aria-busy={avatarChange.pending}
                      disabled={
                        disabled ||
                        (avatarChange.disabled && !avatarChange.pending)
                      }
                      aria-disabled={avatarChange.pending || undefined}
                      onClick={avatarChange.cycle}
                      data-testid="lobby-avatar-change"
                    >
                      {avatar}
                      <span
                        className={styles.avatarOverlay}
                        data-pending={avatarChange.pending || undefined}
                        aria-hidden="true"
                      >
                        {avatarChange.pending ? (
                          <Spinner className="size-7" />
                        ) : (
                          <Repeat size={28} />
                        )}
                      </span>
                    </button>
                  ) : (
                    avatar
                  )}
                  {onEditSelf ? (
                    <button
                      type="button"
                      className={styles.nameButton}
                      aria-label={t("changeDisplayName", { name: member.name })}
                      aria-haspopup="dialog"
                      onClick={(event) => {
                        event.currentTarget.focus();
                        onEditSelf();
                      }}
                      disabled={disabled || nameDisabled}
                    >
                      {name}
                      <Pencil
                        className={styles.pencil}
                        size={14}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    <span className={styles.name}>{name}</span>
                  )}
                  {status}
                </>
              ) : (
                <MemberSelection
                  name={member.name}
                  action="remove"
                  visibleStatus={[
                    isConnected === false && t("disconnected"),
                    hasDuplicateName && duplicateColorName,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  className={styles.peer}
                  disabled={disabled}
                  onSelect={
                    onSelectMember
                      ? () => onSelectMember(member.userId)
                      : undefined
                  }
                >
                  {avatar}
                  <span className={styles.name}>{name}</span>
                  {/* 名前と状態の文字を、読み取りでつなげない。縦並びの flex なので表示には出ない。 */}{" "}
                  {status}
                </MemberSelection>
              )}
            </div>
          );
        })}
        {aiSeats.slice(0, extra.aiSeats).map(({ seatId }, index) => {
          const label = aiSeatLabel(t("aiSeat"), {
            index,
            count: aiSeats.length,
          });
          return (
            <div
              key={seatId}
              className={styles.member}
              data-testid="lobby-ai-seat"
            >
              <MemberSelection
                name={label}
                action="remove"
                className={styles.peer}
                disabled={disabled}
                onSelect={
                  onSelectMember ? () => onSelectMember(seatId) : undefined
                }
              >
                <span
                  aria-hidden="true"
                  className={styles.aiSeat}
                  style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}
                >
                  <span className={styles.aiSeatMark} />
                </span>
                <span className={styles.name}>{label}</span>
              </MemberSelection>
            </div>
          );
        })}
        {extra.invite ? (
          <div className={styles.member}>
            <button
              type="button"
              className={styles.aiInvite}
              disabled={disabled}
              onClick={onInviteAi}
              data-testid="lobby-invite-ai"
            >
              <span
                aria-hidden="true"
                className={styles.aiSeat}
                data-empty="true"
                style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}
              >
                <Plus className={styles.aiSeatPlus} />
              </span>
              <span className={styles.name}>{t("inviteAi")}</span>
            </button>
          </div>
        ) : null}
      </fieldset>
    </TooltipProvider>
  );
}
