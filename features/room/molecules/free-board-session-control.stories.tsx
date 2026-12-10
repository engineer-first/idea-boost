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
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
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
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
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

// 決定するモードの入口。開いた欄のいちばん下で、付箋を押して決めるモードに入る。
export const DecideOpen: Story = {
  args: {
    decide: {
      deciding: false,
      decisionContent: null,
      canStart: true,
      onToggle: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "決定する" }),
    ).toBeEnabled();
  },
};

// 決定するモードの間。閉じていても決定中と分かる。
export const Deciding: Story = {
  args: {
    decide: {
      deciding: true,
      decisionContent: null,
      canStart: true,
      onToggle: fn(),
    },
  },
};

// 決めた後。欄には決めたアイデアと取り消しを出す。
export const DecidedOpen: Story = {
  args: {
    decide: {
      deciding: false,
      decisionContent: "駅前で朝だけ開く小さな本屋",
      canStart: false,
      onToggle: fn(),
      onClear: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "決定を取り消す" }),
    ).toBeVisible();
  },
};

// 発表の入口。タイマーと投票の間から、くじで順番を決めて発表を始める。
export const PresentOpen: Story = {
  args: {
    presentation: { presenting: false, onStart: fn(), onStop: fn() },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "発表を始める" }),
    ).toBeVisible();
  },
};

// 発表ごとに投資する（ADR 0049）を選んだ所。持ち金を $10 / $20 / $50 から選ぶ（既定 $20）。
export const PresentWithInvestOpen: Story = {
  args: PresentOpen.args,
  play: async (context) => {
    await PresentOpen.play?.(context);
    await userEvent.click(
      within(document.body).getByRole("checkbox", {
        name: "発表ごとに投資する",
      }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "$20" }),
    ).toHaveAttribute("aria-pressed", "true");
  },
};

// 投資の間は、投票を始められない。
export const InvestingOpen: Story = {
  args: {
    presentation: {
      presenting: true,
      investing: true,
      onStart: fn(),
      onStop: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "投票を始める" }),
    ).toBeDisabled();
  },
};

// グループ分けを切っている部屋。開いた欄から入れ直すと、残しておいたグループが同じ形で出る。
export const GroupingOffOpen: Story = {
  args: {
    grouping: {
      on: false,
      locked: false,
      disabled: false,
      onToggle: fn(),
      onLockToggle: fn(),
    },
  },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
    );
    await userEvent.click(
      within(document.body).getByRole("button", {
        name: "グループ分けを始める",
      }),
    );
    await expect(args.grouping?.onToggle).toHaveBeenCalledOnce();
  },
};

// グループを確定した部屋。開いた欄から変更を再開できる。
export const GroupingLockedOpen: Story = {
  args: {
    grouping: {
      on: true,
      locked: true,
      disabled: false,
      onToggle: fn(),
      onLockToggle: fn(),
    },
  },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: /タイマー・投票・決定/,
      }),
    );
    await userEvent.click(
      within(document.body).getByRole("button", { name: "変更を再開する" }),
    );
    await expect(args.grouping?.onLockToggle).toHaveBeenCalledOnce();
  },
};
