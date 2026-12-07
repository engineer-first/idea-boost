"use client";
import type { ReactNode } from "react";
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
};

export function CreateRoomSection({
  currentUserId,
  recipePicker,
}: CreateRoomSectionProps) {
  const controls = useRoomCreation(currentUserId);
  return (
    <>
      <CreateRoomSectionView
        key={currentUserId}
        {...controls}
        recipePicker={recipePicker}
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
