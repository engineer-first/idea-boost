import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ADVANCE_NOTICE_MS } from "@/contracts/room-protocol";
import { AdvanceNoticeBand } from "./advance-notice-band";

// 残り時間が減っていく様子を見られるよう、開いた時刻から数える。
const meta = {
  title: "Room/AdvanceNoticeBand",
  component: AdvanceNoticeBand,
  parameters: { layout: "fullscreen" },
  args: {
    cause: "member",
    initiatorName: "あおい",
    phase: { kind: "step", phase: 1, step: 1 },
    endsAt: 0,
    serverOffsetMs: 0,
    stop: { kind: "hold", onStop: fn() },
  },
  render: (args) => (
    <div style={{ paddingBlock: 120 }}>
      <AdvanceNoticeBand
        {...args}
        endsAt={args.endsAt || Date.now() + ADVANCE_NOTICE_MS}
      />
    </div>
  ),
} satisfies Meta<typeof AdvanceNoticeBand>;

export default meta;
type Story = StoryObj<typeof meta>;

// ほかの人が「次のステップへ」を押した。「まって！」で止められる。
export const PressedByMember: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "あおいさんが進めます",
    );
    await userEvent.click(canvas.getByRole("button", { name: "まって！" }));
    await expect(args.stop?.onStop).toHaveBeenCalledOnce();
  },
};

// 自分が押した。ほかの人と同じ「まって！」で取り消せる。
export const PressedBySelf: Story = {
  args: {
    cause: "self",
    initiatorName: undefined,
    stop: { kind: "hold", onStop: fn() },
  },
};

// 全員が票を使い切った。誰も押していないので名前は出ない。
export const VotesComplete: Story = {
  args: {
    cause: "votes",
    initiatorName: undefined,
    phase: { kind: "step", phase: 1, step: 4 },
  },
};

// 共有で最後の人の発表が終わった。誰も押していないので名前は出ない。
export const SharingComplete: Story = {
  args: {
    cause: "sharing",
    initiatorName: undefined,
    phase: { kind: "step", phase: 1, step: 2 },
  },
};

// 1 人で投票するステップで自分が押した。1 票で進めるので、いまの目安も 1 票にする。
export const SoloVoting: Story = {
  args: {
    cause: "self",
    initiatorName: undefined,
    phase: { kind: "step", phase: 1, step: 4 },
    soloVoting: true,
  },
};

// 時間切れ。ほかの予告と同じ長さを数え、「＋1分」で1回だけ延ばせる。
export const TimeUp: Story = {
  args: {
    cause: "timer",
    initiatorName: undefined,
    stop: { kind: "extend", onStop: fn() },
  },
};

// 延長を使った後の時間切れ。止めるボタンは無く、このまま進む。
export const TimeUpAfterExtension: Story = {
  args: {
    cause: "timer",
    initiatorName: undefined,
    stop: null,
  },
};

// 文言がいちばん長いステップ（3-2 → 3-3 2軸評価）と長い名前。
export const LongCopy: Story = {
  args: {
    initiatorName: "とても長い名前のメンバーさんです",
    phase: { kind: "step", phase: 3, step: 2 },
  },
};

// 再接続中など、止める要求を送れない間。
export const StopUnavailable: Story = {
  args: { stop: { kind: "hold", onStop: fn(), disabled: true } },
};

// 決選投票へ戻る予告。行き先は次のステップではなく決選投票で、止めるのは同じ「まって！」。
export const Runoff: Story = {
  args: { phase: { kind: "step", phase: 1, step: 5 }, runoff: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("決選投票");
    await expect(
      canvas.getByRole("button", { name: "まって！" }),
    ).toBeEnabled();
  },
};

// 最後の完了の予告。行き先は「アイデアの完成」だけを出し、止めるのは同じ「まって！」。
export const Completes: Story = {
  args: { phase: { kind: "step", phase: 3, step: 5 }, completes: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "アイデアの完成",
    );
  },
};
