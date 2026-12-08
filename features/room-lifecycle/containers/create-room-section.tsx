"use client";
import type { ReactNode } from "react";
import type { RoomStartChoice } from "@/contracts/room-recipes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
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
};

export function CreateRoomSection({
  currentUserId,
  recipePicker,
  sample,
}: CreateRoomSectionProps) {
  const controls = useRoomCreation(currentUserId);
  // 主ボタンだけで作ったか、どのプリセットで作ったかを数える。テーマは送らない。
  const submit = (name: string, recipeId: RoomStartChoice = "thorough") => {
    void captureAnalyticsEvent("room_create_submitted", { start: recipeId });
    controls.onSubmit(name, recipeId);
  };
  return (
    <>
      <CreateRoomSectionView
        key={currentUserId}
        {...controls}
        onSubmit={submit}
        recipePicker={recipePicker}
        sample={sample}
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
