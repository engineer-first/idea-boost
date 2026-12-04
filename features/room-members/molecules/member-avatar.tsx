// 参加メンバーの顔と、RoomDO が割り当てた付箋と同じ背景色。
// 顔の透過画像と色を分け、
// 誰の付箋かをメンバー一覧と対応付けられるようにする。
//
// サイズは prop で変更できるが、RoomMembers 側では 36px 固定で使う前提。
// 「あなた」マーカーは isMe で枠線（ring）として表現する。
// ホバー時の名前表示は Radix Tooltip で行う。
// TooltipProvider は一覧側（RoomMembers）に 1 つ置き、ここでは Tooltip のみ。

import { Check, WifiOff } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  MEMBER_AVATAR_IDS,
  type MemberAvatarId,
} from "@/contracts/member-avatar";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_PALETTE } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "../logic/note-color";

export type MemberAvatarProps = {
  name: string;
  color: NoteColor;
  avatarId?: MemberAvatarId;
  isConnected?: boolean;
  // 直径 (px)。既定は 36。
  size?: number;
  style?: CSSProperties;
  // 自分自身かどうか。true で青いリング（"あなた" マーカー）。
  isMe?: boolean;
  // 付箋の色見本と並べる一覧で、アイコンの外側に作者色（濃い色）の輪を付ける。自分（isMe）には付けない。
  showColorRing?: boolean;
  // 現在の工程を完了したメンバーかどうか。投票先は表示しない。
  isVotingComplete?: boolean;
  completionLabel?: string;
};

export function MemberAvatar({
  name,
  color,
  avatarId,
  isConnected,
  size = 36,
  style,
  isMe = false,
  showColorRing = false,
  isVotingComplete = false,
  completionLabel,
}: MemberAvatarProps) {
  const t = useTranslations("app.members");
  const face = avatarId ?? MEMBER_AVATAR_IDS[NOTE_COLOR_PALETTE.indexOf(color)];
  // 自分は ring（枠）で識別する。文言の「（あなた）」は付けない。
  const displayName = name || t("unknown");
  const tooltipText =
    isConnected === false
      ? t("disconnected", { name: displayName })
      : displayName;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          role="img"
          aria-label={
            isVotingComplete
              ? t("withStatus", {
                  name: tooltipText,
                  status: completionLabel ?? t("votingComplete"),
                })
              : tooltipText
          }
          data-testid="avatar"
          data-self={isMe ? "true" : undefined}
          data-color-ring={showColorRing && !isMe ? "true" : undefined}
          className={`relative inline-flex shrink-0 items-center justify-center rounded-full border ${NOTE_COLOR_STYLES[color].avatarClassName} ${
            isMe
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background"
              : ""
          }`}
          style={{
            width: size,
            height: size,
            backgroundColor: NOTE_COLOR_STYLES[color].backgroundColor,
            color: NOTE_COLOR_STYLES[color].foregroundColor,
            // 顔の大きさを変えないよう、輪は円の外側に描く。自分の輪（isMe）とは重ねない。
            boxShadow:
              showColorRing && !isMe
                ? `0 0 0 2px ${NOTE_COLOR_STYLES[color].accentColor}`
                : undefined,
            ...style,
          }}
        >
          <span
            className="absolute inset-0 overflow-hidden rounded-full"
            aria-hidden="true"
          >
            <Image
              src={`/avatars/${face}.webp`}
              alt=""
              width={size}
              height={size}
              unoptimized
              // 切断中は顔を薄くし、全員チェックの分母から外れている人を一目で分かるようにする。
              className={`size-full object-contain ${isConnected === false ? "opacity-40 grayscale" : ""}`}
              draggable={false}
            />
          </span>
          {isConnected === false ? (
            <span
              data-testid="member-disconnected"
              aria-hidden="true"
              className="absolute -bottom-1 -left-1 inline-flex size-4 items-center justify-center rounded-full border-2 border-background bg-muted-foreground text-background"
            >
              <WifiOff className="size-2.5" />
            </span>
          ) : null}
          {isVotingComplete ? (
            <span
              data-testid="member-voting-complete"
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 inline-flex size-4 items-center justify-center rounded-full border-2 border-background bg-state-decided text-background "
            >
              <Check className="size-2.5" strokeWidth={3} />
            </span>
          ) : null}
        </div>
      </TooltipTrigger>
      <TooltipContent>{tooltipText}</TooltipContent>
    </Tooltip>
  );
}
