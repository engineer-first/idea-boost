import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { OutcomeBreakDialog } from "./outcome-break-dialog";

const meta = {
  title: "Room/OutcomeBreakDialog",
  component: OutcomeBreakDialog,
  args: {
    open: true,
    idea: "駅までの屋根マップ",
    started: { mockup: false, prd: false },
    onSelect: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof OutcomeBreakDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 完了して成果の盤面に着いた、最初の 1 回。 */
export const First: Story = {};

/** 2 人目が着いたとき。ほかの人が始めた道に小さな見本が付き、できた PRD は「PRD を開く」になる。 */
export const SecondPerson: Story = {
  args: { started: { mockup: true, prd: true } },
};

/** スマホでは道を縦に並べる。 */
export const Phone: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
