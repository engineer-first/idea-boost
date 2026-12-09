import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import { listFlowSteps } from "@/contracts/room-flow";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { FlowBoardSample } from "./flow-board-sample";

function Sample({
  skipped = [],
  initial,
}: {
  skipped?: SkippedSteps;
  initial: string;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <FlowBoardSample
      steps={listFlowSteps(skipped)}
      skippedSteps={skipped}
      selected={selected}
      onSelect={setSelected}
      stepName={(key) => key}
    />
  );
}

const meta = {
  title: "Room/FlowBoardSample",
  component: Sample,
  args: { initial: "1-1" },
  decorators: [
    (Story) => (
      <div style={{ width: 440 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Sample>;
export default meta;
type Story = StoryObj<typeof meta>;

// 書く：自分だけに見えるマイ付箋。
export const Write: Story = { name: "書く" };
// 共有：盤面に付箋が並ぶ。
export const Share: Story = { name: "共有", args: { initial: "1-2" } };
// グループ化：枠と名前が付く。
export const Group: Story = { name: "グループ化", args: { initial: "1-3" } };
// 2軸評価：軸の上に置く。
export const AxisMap: Story = { name: "2軸評価", args: { initial: "3-3" } };
// 投票：シールが付く。
export const Vote: Story = { name: "投票", args: { initial: "1-4" } };
// 決定：本物と同じはんこが押される。
export const Decide: Story = { name: "決定", args: { initial: "1-5" } };
// 投票とグループ化を外すと、決定の画面に票も枠も無い。
export const DecideWithoutVote: Story = {
  name: "決定（投票・グループ化を外した）",
  args: { initial: "1-5", skipped: ["1-3", "1-4"] },
};

// 通しで見るの途中。ステップの間に本物の予告の帯を縮めて重ねる。
export const PlayingNotice: Story = {
  name: "通しで見る（予告の帯）",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "通しで見る" }));
    await canvas.findByTestId("advance-notice-band", undefined, {
      timeout: 4000,
    });
  },
};
