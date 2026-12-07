import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
  buildEndedTimer,
  buildPausedTimer,
  buildRunningTimer,
  ROOM_TIMER_FIXTURE_NOW,
} from "./room-timer.fixture";
import { RoomTimerGauge } from "./room-timer-gauge";

const meta = {
  title: "Room/RoomTimerGauge",
  component: RoomTimerGauge,
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "mobile1" },
    docs: {
      description: {
        component:
          "スマホ縦のタイマー。画面の上端に残り時間のゲージと秒数を 1 行で出し、開始・再開・＋1分は右端のボタンで行う。",
      },
    },
  },
  args: {
    timer: { status: "idle" },
    serverOffsetMs: 0,
    disabled: false,
    initialDurationMs: 300_000,
    onStart: fn(),
    onResume: fn(),
    onExtend: fn(),
    now: () => ROOM_TIMER_FIXTURE_NOW,
  },
} satisfies Meta<typeof RoomTimerGauge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByTestId("room-timer"));
    await expect(args.onStart).toHaveBeenCalledWith(300_000);
  },
};
export const Running: Story = {
  args: {
    timer: buildRunningTimer({ durationMs: 300_000, remainingMs: 200_000 }),
  },
};
export const LastMinute: Story = {
  args: {
    timer: buildRunningTimer({ durationMs: 300_000, remainingMs: 45_000 }),
  },
};
export const Paused: Story = {
  args: { timer: buildPausedTimer() },
};
export const Ended: Story = {
  args: { timer: buildEndedTimer() },
};
/** 延長も使い切った時間切れ。PC は円ごと消すが、ゲージは空のまま残して上の欄を動かさない。 */
export const EndedAfterExtension: Story = {
  args: {
    timer: { status: "ended", durationMs: 60_000, extensionUsed: true },
  },
};
/** 切断中など押せない間は、ボタンの面を外して破線の枠にする。 */
export const Disabled: Story = {
  args: { timer: buildPausedTimer(), disabled: true },
};
