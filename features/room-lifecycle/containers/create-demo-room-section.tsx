"use client";

import { DEMO_THEMES } from "@/contracts/demo-room";
import type { DemoThemeId } from "@/contracts/demo-theme-id";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  participationSwitchKey,
  participationSwitchProps,
} from "../logic/participation-switch-props";
import { useRoomCreation } from "../logic/use-room-creation";
import { DemoThemePicker } from "../molecules/demo-theme-picker";
import { ParticipationSwitch } from "./participation-switch";
import { RoomReauthentication } from "./room-reauthentication";

// 展示のデモの入口。テーマを選ぶと、そのテーマの見本を入れられるルームを作る。
export function CreateDemoRoomSection({
  currentUserId,
}: {
  currentUserId: string;
}) {
  const controls = useRoomCreation(currentUserId);
  const start = (theme: DemoThemeId) => {
    void captureAnalyticsEvent("room_create_submitted", { start: "demo" });
    controls.onSubmit(DEMO_THEMES[theme].roomName, { kind: "demo", theme });
  };
  return (
    <>
      <DemoThemePicker
        pending={controls.pending}
        message={controls.message}
        onPick={start}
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
