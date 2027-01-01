"use client";

import { Hand, Minus, MousePointer2, Plus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import type { RoomPhase } from "@/contracts/phase";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { useSoloDemo } from "../logic/use-solo-demo";
import { BoardContext } from "../molecules/board-context";
import { SkippedStepsProvider } from "../molecules/skipped-steps-context";
import { SoloDemoStarting } from "../molecules/solo-demo-starting";
import { RoomLobbyView } from "./room-lobby-view";

export type RoomEntryPreviewProps = {
  roomId?: string;
  phase: RoomPhase;
  members: ProtocolMember[];
  currentUserId: string;
  inviteCode: string;
  inviteUrl: string;
};
const noop = (): void => {};

export type RoomCreatingPreviewProps = { currentUserId: string };

/** 作っている途中の開始待ち。名前・顔・招待コードは決まっていないので、場所だけ空けて描かない。 */
export function RoomCreatingPreview({
  currentUserId,
}: RoomCreatingPreviewProps) {
  return (
    <div
      inert
      aria-hidden="true"
      className="h-full min-h-0 flex-1 overflow-hidden py-4"
      data-testid="room-creating-preview"
    >
      <RoomLobbyView
        creating
        phase={{ kind: "lobby" }}
        // 作った本人 1 人で始まる。移った後と席の数・大きさを合わせるため、1 人分と AI の空き席を渡す。
        members={[{ userId: currentUserId, name: "\u00a0", color: "yellow" }]}
        onInviteAi={noop}
        currentUserId={currentUserId}
        inviteCode="000000"
        inviteUrl=""
        connectionStatus="connecting"
        settingsLoaded={false}
        isStarting={false}
        isLeaving={false}
        onStart={noop}
        onLeave={noop}
      />
    </div>
  );
}

// 入室確認前の背景。表示専用で、WS接続・本文取得・共有操作を行わない。
export function RoomEntryPreview({ roomId, ...props }: RoomEntryPreviewProps) {
  const t = useTranslations("app.roomEntryPreview");
  // 1 人で見るデモは開始待ちを見せないので、その前の背景にも描かない。
  const soloDemo = useSoloDemo(roomId);
  if (soloDemo && props.phase.kind === "lobby") return <SoloDemoStarting />;
  return (
    <div
      inert
      aria-hidden="true"
      className={`h-full min-h-0 flex-1 overflow-hidden ${props.phase.kind === "lobby" ? "py-4" : ""}`}
      data-testid="room-entry-preview"
    >
      {props.phase.kind === "lobby" ? (
        <RoomLobbyView
          {...props}
          connectionStatus="connecting"
          // 入室を確かめる前はルームの状態を読まないので、進み方は決まっていない。既定の本流を仮に描かない。
          settingsLoaded={false}
          isStarting={false}
          isLeaving={false}
          onStart={noop}
          onLeave={noop}
        />
      ) : (
        <div className="relative h-full bg-muted/20">
          <div className="absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-4 p-3 sm:p-6">
            <div className="w-full max-w-[306px]">
              {/* 状態を読まないので外したステップ・並びが分からない。並びで変わる表示は描かない。 */}
              <SkippedStepsProvider skippedSteps={[]} known={false}>
                <BoardContext
                  phase={props.phase}
                  hmwDecidedIssue={null}
                  decidedHmw={null}
                />
              </SkippedStepsProvider>
            </div>
            <div className="flex h-14 items-center gap-2 rounded-lg border border-border bg-background px-4 text-base">
              <Users className="size-4" />
              {t("participantCount", { count: props.members.length })}
            </div>
          </div>
          <p className="absolute bottom-24 inset-x-4 text-center text-base text-muted-foreground">
            {t("loadingNotes")}
          </p>
          <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-5 rounded-lg border border-border bg-background px-5 py-3 text-muted-foreground">
            <MousePointer2 className="size-5" />
            <Hand className="size-5" />
            <span className="h-6 w-px bg-border" />
            <Minus className="size-4" />
            <span className="text-base tabular-nums">100%</span>
            <Plus className="size-4" />
          </div>
        </div>
      )}
    </div>
  );
}
