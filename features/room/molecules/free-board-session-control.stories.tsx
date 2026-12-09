import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { FreeBoardSessionControl } from "./free-board-session-control";

const NOW = 1_720_000_000_000;

const meta = {
  title: "Room/FreeBoardSessionControl",
  component: FreeBoardSessionControl,
  args: {
    timer: { status: "idle" },
    serverOffsetMs: 0,
    disabled: false,
    voting: false,
    now: () => NOW,
    onStart: fn(),
    onPause: fn(),
    onResume: fn(),
    onExtend: fn(),
    onReset: fn(),
    onVoteToggle: fn(),
  },
  decorators: [
    (Story) => (
      // 欄は右上のボタンから下へ開くので、下と左に場所を空けて右に寄せる。
      <div className="flex min-h-[28rem] justify-end p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FreeBoardSessionControl>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

// 開いた欄。上でタイマーの長さを選んで始め、下で投票に入る。
export const IdleOpen: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /タイマーと投票/ }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "5分で始める" }),
    ).toBeVisible();
  },
};

// 計っている間。閉じていても残り時間が出る。
export const Running: Story = {
  args: {
    timer: { status: "running", endsAt: NOW + 270_000, durationMs: 300_000 },
  },
};

export const RunningOpen: Story = {
  args: Running.args,
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /タイマーと投票/ }),
    );
  },
};

export const Paused: Story = {
  args: {
    timer: { status: "paused", remainingMs: 90_000, durationMs: 300_000 },
  },
};

export const TimeUp: Story = {
  args: { timer: { status: "ended", durationMs: 300_000 } },
};

// 投票中。閉じていても投票中と分かる。
export const VotingWhileRunning: Story = {
  args: { ...Running.args, voting: true },
};

// スマホ縦の幅。ボタンは残り時間だけを出す。
export const PhoneRunning: Story = {
  args: Running.args,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
