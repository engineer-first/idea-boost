import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TimerClockFace } from "./timer-clock-face";

const meta = {
  title: "Room/TimerClockFace",
  component: TimerClockFace,
  args: {
    status: "running",
    elapsedDegrees: 135,
    color: "var(--ib-color-primary)",
  },
  decorators: [
    (Story) => (
      <div className="flex items-center gap-6 p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TimerClockFace>;
export default meta;
type Story = StoryObj<typeof meta>;

// 流れの浮いた時計の大きさ。影は浮いた時計の枠が持つ。
export const Running: Story = { args: { label: "03:08" } };

export const Idle: Story = {
  args: { status: "idle", elapsedDegrees: 0, label: "5分" },
};

export const Paused: Story = {
  args: { status: "paused", elapsedDegrees: 220, label: "01:57" },
};

export const Ended: Story = {
  args: { status: "ended", elapsedDegrees: 360, label: "5分" },
};

// フリーボードでは時間切れの後も押せば始め直せるので、戻す印でなく再生の印。
export const EndedRestartable: Story = {
  args: { status: "ended", elapsedDegrees: 360, restartable: true },
};

// 残り 30 秒を切った所。輪・数字・面が危険の色になる。
export const Urgent: Story = {
  args: {
    elapsedDegrees: 330,
    color: "var(--ib-color-danger)",
    label: "00:25",
    urgency: "half",
  },
};

// 開いた欄の残り時間の横（lg）と、上のバーのボタンの中（sm）。影を部品に付ける。
export const FramedSizes: Story = {
  render: (args) => (
    <>
      {(["idle", "running", "paused", "ended"] as const).map((status) => (
        <span key={status} className="flex items-center gap-3">
          <TimerClockFace
            {...args}
            size="lg"
            framed
            restartable
            status={status}
            elapsedDegrees={
              status === "idle" ? 0 : status === "ended" ? 360 : 135
            }
          />
          <TimerClockFace
            {...args}
            size="sm"
            framed
            restartable
            status={status}
            elapsedDegrees={
              status === "idle" ? 0 : status === "ended" ? 360 : 135
            }
          />
        </span>
      ))}
    </>
  ),
};
