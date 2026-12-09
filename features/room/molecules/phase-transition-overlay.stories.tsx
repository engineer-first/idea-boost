import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { buildCarryover } from "@/contracts/room-protocol.fixture";
import { PhaseTransitionOverlay } from "./phase-transition-overlay";

// 盤面の上に重ねる動きは 2 秒で終わるので、「もう一度」で何度でも見直せるようにする。
const meta = {
  title: "Room/PhaseTransitionOverlay",
  component: PhaseTransitionOverlay,
  parameters: { layout: "fullscreen" },
  args: {
    from: 1,
    to: 2,
    carryover: buildCarryover({ content: "朝の支度が間に合わない" }),
  },
  render: function Render(args) {
    const [run, setRun] = useState(0);
    return (
      <div style={{ position: "relative", height: "100vh" }}>
        <button
          type="button"
          style={{ position: "absolute", top: 8, left: 8 }}
          onClick={() => setRun((value) => value + 1)}
        >
          もう一度
        </button>
        <PhaseTransitionOverlay key={run} {...args} />
      </div>
    );
  },
} satisfies Meta<typeof PhaseTransitionOverlay>;

export default meta;
type Story = StoryObj<typeof meta>;

// 課題を決めて、問いの盤面へ移る。決めた課題を運ぶ。
export const IssueToQuestion: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "問いのフェーズの盤面に移りました",
    );
    await userEvent.click(canvas.getByRole("button", { name: "もう一度" }));
    await expect(
      canvas.getByTestId("phase-transition-carryover"),
    ).toBeInTheDocument();
  },
};

// 問いを決めて、アイデアの盤面へ移る。
export const QuestionToIdea: Story = {
  args: {
    from: 2,
    to: 3,
    carryover: buildCarryover({
      phase: 2,
      content: "どうすれば朝の支度を 10 分早く終えられるか？",
      color: "blue",
    }),
  },
};

// 「視差効果を減らす」設定。フェーズ名を短く出すだけ。
export const ReducedMotion: Story = {
  args: { from: 2, to: 3, reduced: true },
};

// スマホ縦。盤面の枠は画面の縦横比のまま並び、文字は幅に合わせて小さくする。
export const Phone: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
