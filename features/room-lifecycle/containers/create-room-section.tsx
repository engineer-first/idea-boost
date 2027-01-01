"use client";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { takeHomeThemeDraftOrigin } from "@/lib/room-client/home-theme-draft";
import type { PendingRoomStart } from "@/lib/room-client/pending-room-recipe";
import {
  participationSwitchKey,
  participationSwitchProps,
} from "../logic/participation-switch-props";
import { useRoomCreation } from "../logic/use-room-creation";
import { CreateRoomSectionView } from "../templates/create-room-section-view";
import { ParticipationSwitch } from "./participation-switch";
import { RoomReauthentication } from "./room-reauthentication";

export type CreateRoomSectionProps = {
  currentUserId: string;
  // 流れの見本を選ぶ欄（app/ が room feature の部品を差し込む）。
  recipePicker?: ReactNode;
  // これからすることとできあがりの例（app/ が room feature の部品を差し込む）。
  sample?: ReactNode;
  // 「自分でカスタム」の画面で使う形。
  variant?: "home" | "custom";
  // テーマの例の始まりの番号。
  themeStart?: number;
  // 作っている間に画面へ重ねる、開始待ちの見た目（app/ が room feature の部品を差し込む）。
  opening?: ReactNode;
  // 開始待ちを重ねる場所の id。渡さなければこの欄の中に置く。
  openingContainerId?: string;
};

export function CreateRoomSection({
  currentUserId,
  recipePicker,
  sample,
  variant,
  themeStart,
  opening,
  openingContainerId,
}: CreateRoomSectionProps) {
  const { opening: isOpening, ...controls } = useRoomCreation(currentUserId);
  const [openingContainer, setOpeningContainer] = useState<HTMLElement | null>(
    null,
  );
  useEffect(() => {
    setOpeningContainer(
      openingContainerId ? document.getElementById(openingContainerId) : null,
    );
  }, [openingContainerId]);
  const openingView =
    isOpening && opening ? (
      <div className="absolute inset-0 z-10 bg-background">{opening}</div>
    ) : null;
  // 主ボタンだけで作ったか、どのプリセットか、自分で組み立てた流れかを数える。テーマも設定の中身も送らない。
  // LP の付箋に書いた困りごとをそのまま使って作ったときは、そのことも数える（LP → ルーム作成の率を見る）。
  const submit = (name: string, start: PendingRoomStart = "thorough") => {
    const from = takeHomeThemeDraftOrigin(name);
    void captureAnalyticsEvent("room_create_submitted", {
      start: typeof start === "string" ? start : start.kind,
      ...(from ? { from } : {}),
    });
    controls.onSubmit(name, start);
  };
  return (
    <>
      <CreateRoomSectionView
        key={currentUserId}
        {...controls}
        onSubmit={submit}
        recipePicker={recipePicker}
        sample={sample}
        variant={variant}
        themeStart={themeStart}
      />
      {openingContainer
        ? createPortal(openingView, openingContainer)
        : openingView}
      {controls.switching && (
        <ParticipationSwitch
          key={participationSwitchKey(controls.switching)}
          currentUserId={currentUserId}
          {...participationSwitchProps(controls.switching)}
          onReady={controls.onSwitchReady}
        />
      )}
      {controls.reauthentication && (
        <RoomReauthentication
          operation={controls.reauthentication}
          onBack={controls.onCancelReauthentication}
        />
      )}
    </>
  );
}
