"use client";
import type { ReactNode } from "react";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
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
  // 「自分でカスタム」の画面で使う形と、ホームから引き継いだテーマ。
  variant?: "home" | "custom";
  initialName?: string;
};

export function CreateRoomSection({
  currentUserId,
  recipePicker,
  sample,
  variant,
  initialName,
}: CreateRoomSectionProps) {
  const controls = useRoomCreation(currentUserId);
  // 主ボタンだけで作ったか、どのプリセットか、自分で組み立てた流れかを数える。テーマも設定の中身も送らない。
  const submit = (name: string, start: PendingRoomStart = "thorough") => {
    void captureAnalyticsEvent("room_create_submitted", {
      start: typeof start === "string" ? start : "custom",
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
        initialName={initialName}
      />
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
