import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AskChips } from "./ask-chips";

const meta = {
  title: "Room/AskChips",
  component: AskChips,
  args: {
    chips: [
      { key: "note:a", label: "夜も使いたい" },
      { key: "graph:b", label: "#3" },
    ],
    onRemove: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-md bg-card p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AskChips>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 選んだ物が少ないとき。札の × で外す。 */
export const Few: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "#3 を外す" }));
    await expect(args.onRemove).toHaveBeenCalledWith("graph:b");
  },
};
/** 多いとき。4 つまで並べ、残りは数でまとめる。長い付箋の文は札の幅で切る。 */
export const Many: Story = {
  args: {
    chips: [
      { key: "note:a", label: "授業の合間の 30 分で終わる…" },
      { key: "note:b", label: "夜も使いたい" },
      { key: "image:c", label: "画面 1" },
      { key: "prd", label: "PRD" },
      { key: "outcome:map", label: "まとめマップ" },
      { key: "outcome:nextSteps", label: "次に試すこと" },
      { key: "graph:d", label: "#4" },
    ],
  },
};
/** 置いている間は外せない。 */
export const Disabled: Story = { args: { disabled: true } };
