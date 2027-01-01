"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import {
  MemberAvatar,
  MemberColorChip,
  MemberSelection,
  NOTE_COLOR_NAMES,
} from "@/features/room-members";
import type { Member, PhaseProgressState } from "../logic/room-reducer";

export type RoomMembersPopoverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 参加者の顔を並べたボタンを出すか。出さないときは、ほかの入口から開いた一覧だけを同じ所に出す。 */
  hasTrigger: boolean;
  members: readonly Member[];
  /** 自分の AI として入った席の数。名前も持ち主も出さず、人の数には入れない。 */
  aiSeatCount: number;
  currentUserId: string;
  /** 完了の印を付ける人（投票で票を使い切った人）。 */
  completedMemberIds: readonly string[];
  progress: PhaseProgressState;
  /** ボタンに並べる顔で、自分を先頭にするか。狭い幅でも自分を省かないため。操作中の状態では並びを変えない。 */
  selfFirst: boolean;
  /** 一覧の人を押せないようにする。 */
  disabled: boolean;
  onEditSelf?: () => void;
  onSelectMember?: (userId: string) => void;
};

/** 参加者の顔を並べたボタンと、押すと開く一覧。一覧から自分の名前を変え、ほかの人を外せる。 */
export function RoomMembersPopover({
  open,
  onOpenChange,
  hasTrigger,
  members,
  aiSeatCount,
  currentUserId,
  completedMemberIds,
  progress,
  selfFirst,
  disabled,
  onEditSelf,
  onSelectMember,
}: RoomMembersPopoverProps) {
  const t = useTranslations("app.boardHeader");
  const chipIdPrefix = useId();
  const hudMembers = selfFirst
    ? [...members].sort(
        (a, b) =>
          Number(b.userId === currentUserId) -
          Number(a.userId === currentUserId),
      )
    : members;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {hasTrigger ? null : (
        <PopoverAnchor asChild>
          <span aria-hidden="true" className="h-10 w-0 shrink-0" />
        </PopoverAnchor>
      )}
      {hasTrigger ? (
        <PopoverTrigger asChild>
          <Hint label={t("openParticipants")}>
            <Button
              type="button"
              variant="ghost"
              className="text-sm h-10 gap-2 px-2 max-[900px]:w-[52px] max-[900px]:gap-0 max-[900px]:px-0"
              data-member-menu-origin
            >
              {/* 「+2」も名前に含め、音声操作で見えている文字を言えば押せるようにする（人数は幅で変わる）。 */}
              <span className="sr-only">
                {aiSeatCount > 0
                  ? t("participantsCountWithAi", {
                      count: members.length,
                      ai: aiSeatCount,
                    })
                  : t("participantsCount", { count: members.length })}
              </span>
              <span className="flex items-center pl-2 max-[900px]:pl-0">
                <span className="contents" aria-hidden="true">
                  {hudMembers.slice(0, 10).map((member, index) => (
                    <span
                      key={member.userId}
                      className={`relative ${
                        index >= 3
                          ? "hidden xl:inline-flex"
                          : index >= 1
                            ? "hidden lg:inline-flex"
                            : "inline-flex"
                      } ${index > 0 ? "-ml-2" : ""}`}
                      style={{ zIndex: 10 - index }}
                    >
                      <MemberAvatar
                        name={member.name}
                        avatarId={member.avatarId}
                        color={member.color}
                        size={28}
                        isMe={member.userId === currentUserId}
                        isVotingComplete={completedMemberIds.includes(
                          member.userId,
                        )}
                        completionLabel={t("votingComplete")}
                        isConnected={
                          progress.progressRevision > 0
                            ? progress.connectedUserIds.includes(member.userId)
                            : undefined
                        }
                      />
                    </span>
                  ))}
                </span>
                <span
                  data-testid="member-overflow-indicator"
                  className={`relative z-20 -ml-1 size-7 shrink-0 items-center justify-center rounded-full border-2 border-background bg-muted text-xs font-semibold tabular-nums text-foreground ${
                    members.length > 10
                      ? "inline-flex"
                      : members.length > 3
                        ? "inline-flex xl:hidden"
                        : members.length > 1
                          ? "inline-flex lg:hidden"
                          : "hidden"
                  }`}
                >
                  <span className="hidden xl:inline">
                    +{Math.max(0, members.length - 10)}
                  </span>
                  <span className="hidden lg:inline xl:hidden">
                    +{Math.max(0, members.length - 3)}
                  </span>
                  <span className="lg:hidden">
                    +{Math.max(0, members.length - 1)}
                  </span>
                </span>
                {aiSeatCount > 0 ? (
                  <span
                    data-testid="member-ai-seat-marks"
                    className="ml-1 inline-flex items-center max-[900px]:hidden"
                  >
                    {Array.from({ length: aiSeatCount }, (_, index) => (
                      <AiSeatMark
                        // 席は名前を持たないので並びの位置で区別する。
                        // biome-ignore lint/suspicious/noArrayIndexKey: 席の印は数だけを表す
                        key={index}
                        size={28}
                        className={index > 0 ? "-ml-2" : ""}
                      />
                    ))}
                  </span>
                ) : null}
              </span>
            </Button>
          </Hint>
        </PopoverTrigger>
      ) : null}
      <PopoverContent className="w-72" aria-label={t("participantsList")}>
        <p className="mb-3 text-base font-semibold">
          {t("participantsCount", { count: members.length })}
        </p>
        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto p-1">
          {members.map((member) => (
            <li
              key={member.userId}
              data-testid={`member-row-${member.userId}`}
              data-self={member.userId === currentUserId ? "true" : undefined}
              className="flex min-w-0 items-center gap-2"
            >
              <MemberSelection
                name={
                  member.userId === currentUserId && onEditSelf
                    ? t("participantRename", { name: member.name })
                    : member.name
                }
                action={member.userId === currentUserId ? undefined : "remove"}
                className="flex min-h-11 w-full min-w-0 items-center gap-2 p-1"
                describedBy={`${chipIdPrefix}-${member.userId}`}
                disabled={disabled}
                onSelect={
                  member.userId === currentUserId && onEditSelf
                    ? () => {
                        onOpenChange(false);
                        onEditSelf();
                      }
                    : onSelectMember && member.userId !== currentUserId
                      ? () => {
                          onOpenChange(false);
                          onSelectMember(member.userId);
                        }
                      : undefined
                }
              >
                <MemberAvatar
                  name={member.name}
                  avatarId={member.avatarId}
                  color={member.color}
                  size={32}
                  isMe={member.userId === currentUserId}
                  showColorRing
                  isVotingComplete={completedMemberIds.includes(member.userId)}
                  completionLabel={t("votingComplete")}
                  isConnected={
                    progress.progressRevision > 0
                      ? progress.connectedUserIds.includes(member.userId)
                      : undefined
                  }
                />
                <span className="min-w-0 flex-1 break-words text-base">
                  {member.name}
                </span>
                {member.userId === currentUserId && onEditSelf ? (
                  <Pencil
                    className="size-3 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                ) : null}
                {members.filter((m) => m.name === member.name).length > 1 ? (
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-xs text-muted-foreground"
                  >
                    {NOTE_COLOR_NAMES[member.color]}
                  </span>
                ) : null}
                {member.userId === currentUserId ? (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t("you")}
                  </span>
                ) : null}
                <MemberColorChip
                  color={member.color}
                  id={`${chipIdPrefix}-${member.userId}`}
                />
              </MemberSelection>
            </li>
          ))}
          {Array.from({ length: aiSeatCount }, (_, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: 席は名前を持たず数だけを表す
              key={index}
              data-testid="ai-seat-row"
              className="flex min-h-11 min-w-0 items-center gap-2 p-1"
            >
              <AiSeatMark size={32} />
              <span className="min-w-0 flex-1 text-base">{t("aiSeat")}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

// 自分の AI の席の印。付箋の AI の印（水色・右上の小さなひし形）と同じ形にそろえる。
function AiSeatMark({
  size,
  className = "",
}: {
  size: 28 | 32;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="ai-seat-mark"
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full border-2 border-ai-seat bg-ai-seat-soft ring-2 ring-background ${className}`}
      style={{ width: size, height: size }}
    >
      <span className="size-2 rotate-45 bg-ai-seat" />
    </span>
  );
}
